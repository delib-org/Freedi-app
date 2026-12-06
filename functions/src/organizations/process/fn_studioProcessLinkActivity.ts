import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v1';
import {
	PROCESS_TOOL_REGISTRY,
	STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE,
	StudioProcessLinkActivityRequestSchema,
	type StudioProcess,
	type StudioProcessActivityRef,
	type StudioProcessLinkActivityResponse,
	type StudioProcessLinkRef,
} from '@freedi/shared-types';
import { loadOrgAdmins, loadProcessAnchor } from './processAccess';
import { PROCESS_CALLABLE_OPTIONS, runProcessCall } from './processCall';
import { ensureProcessLinkRecords } from './linkRecords';
import { mutateProcess, readReconciled } from './processStore';
import { nullToUndefined } from './requestHelpers';
import {
	resolveActivityRefs,
	type LinkGrantPlan,
	type ResolvedActivity,
	type ResolvedBody,
} from './resolveActivityRef';
import { applyLink, findStage, refMatches, type LinkEntry } from './stageOps';

/** The reference to store: what resolve found, plus who added it and when. */
function buildRef(body: ResolvedBody, uid: string, now: number): StudioProcessActivityRef {
	const common = { title: body.title, addedBy: uid, addedAt: now };
	switch (body.kind) {
		case 'statement':
			return {
				...common,
				kind: 'statement',
				activityId: body.statementId,
				statementId: body.statementId,
			};
		case 'survey':
			return {
				...common,
				kind: 'survey',
				activityId: body.statementId,
				surveyId: body.surveyId,
				statementId: body.statementId,
				questionIds: body.questionIds,
			};
		case 'tableAssignment':
			return {
				...common,
				kind: 'tableAssignment',
				activityId: body.tableAssignmentId,
				tableAssignmentId: body.tableAssignmentId,
			};
	}
}

/** The first input the caller repeated is kept; a second copy adds nothing. */
function dedupe(refs: readonly StudioProcessLinkRef[]): StudioProcessLinkRef[] {
	const seen = new Set<string>();

	return refs.filter((ref) => {
		const key = `${ref.kind}:${ref.id}`;
		if (seen.has(key)) return false;
		seen.add(key);

		return true;
	});
}

/** Refuses a ref the stage's tool cannot hold, naming it. */
function assertFitsTool(
	tool: StudioProcess['stages'][number]['tool'],
	refs: readonly StudioProcessLinkRef[],
) {
	const allowed: readonly string[] = PROCESS_TOOL_REGISTRY[tool].refKinds;
	const odd = refs.find((ref) => !allowed.includes(ref.kind));
	if (odd) {
		throw new HttpsError('failed-precondition', "That activity does not match this stage's tool", {
			kind: odd.kind,
			id: odd.id,
			reason: 'wrong-tool',
		});
	}
}

function assertAllAllowed(resolved: readonly ResolvedActivity[]): void {
	const refused = resolved.find((item) => !item.allowed);
	if (!refused) return;
	throw new HttpsError(
		refused.reason === 'not-found' ? 'not-found' : 'permission-denied',
		'This organization cannot link that activity',
		{ kind: refused.kind, id: refused.inputId, reason: refused.reason },
	);
}

/**
 * Links one or several existing activities into a stage. All or nothing:
 * every ref is resolved and authorized first, and a single refusal (or an
 * activity of another tool) adds nothing and names the odd one.
 *
 * Order, so a reference never exists without the authority behind it:
 *   1. resolve and authorize every ref (read only, nothing written yet);
 *   2. write the link record + admin subscriptions the org does not hold yet;
 *   3. one transaction adds the references to the stage.
 * A record left by a failed step 3 is hidden from the board and the retry is
 * idempotent.
 */
export const fn_studioProcessLinkActivity = onCall(
	PROCESS_CALLABLE_OPTIONS,
	async (request: CallableRequest<unknown>): Promise<StudioProcessLinkActivityResponse> =>
		runProcessCall(
			'studioProcess.linkActivity',
			request,
			StudioProcessLinkActivityRequestSchema,
			async (data, caller) => {
				const { organizationId, processId, stageId } = data;
				const move = data.move === true;
				const anchor = await loadProcessAnchor(organizationId, processId);
				const view = await readReconciled(anchor);
				const stage = findStage(view, stageId);
				if (!stage) throw new HttpsError('not-found', 'Stage not found');

				const inputs = dedupe(data.refs);
				assertFitsTool(stage.tool, inputs);

				// What the stage already holds is only relabelled, so it is not resolved again.
				const fresh = inputs.filter(
					(input) => !stage.activities.some((ref) => refMatches(ref, input.kind, input.id)),
				);
				const admins = await loadOrgAdmins(organizationId, caller);
				const resolved = await resolveActivityRefs(fresh, {
					uid: caller.uid,
					organizationId,
					adminUserIds: new Set(admins.map((admin) => admin.userId)),
				});
				assertAllAllowed(resolved);

				const now = Date.now();
				const resolvedByInput = new Map(
					resolved.map((item) => [`${item.kind}:${item.inputId}`, item]),
				);
				const entries: LinkEntry[] = inputs.map((input) => {
					const item = resolvedByInput.get(`${input.kind}:${input.id}`);

					return {
						kind: input.kind,
						inputId: input.id,
						label: nullToUndefined(input.label),
						ref: item?.body ? buildRef(item.body, caller.uid, now) : null,
					};
				});

				// Refuse what the transaction would refuse BEFORE step 2 writes anything.
				const newRefs = entries.flatMap((entry) => (entry.ref ? [entry.ref] : []));
				const heldElsewhere = newRefs.find(
					(ref) =>
						!stage.activities.some((held) => held.activityId === ref.activityId) &&
						view.stages.some(
							(other) =>
								other.stageId !== stageId &&
								other.activities.some((held) => held.activityId === ref.activityId),
						),
				);
				if (heldElsewhere && !move) {
					const holder = view.stages.find((other) =>
						other.activities.some((held) => held.activityId === heldElsewhere.activityId),
					);
					throw new HttpsError('already-exists', 'That activity is already in another stage', {
						stageId: holder?.stageId,
						activityId: heldElsewhere.activityId,
					});
				}
				if (stage.activities.length + newRefs.length > STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE) {
					throw new HttpsError('resource-exhausted', 'This stage holds too many activities');
				}

				const plans = resolved.flatMap((item): LinkGrantPlan[] => (item.grant ? [item.grant] : []));
				if (plans.length > 0) await ensureProcessLinkRecords(organizationId, caller, admins, plans);

				const { process, result: activityIds } = await mutateProcess(anchor, {
					now,
					mutate: (draft) => applyLink(draft, stageId, entries, move),
				});

				logger.info('[fn_studioProcessLinkActivity] Activities linked', {
					organizationId,
					processId,
					stageId,
					count: activityIds.length,
					granted: plans.length,
					moved: heldElsewhere !== undefined,
				});

				return { activityIds, version: process.version };
			},
		),
);
