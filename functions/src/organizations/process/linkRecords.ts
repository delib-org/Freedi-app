import {
	Collections,
	type OrganizationActivity,
	type OrganizationMember,
	type StudioProcess,
	getOrganizationActivityId,
} from '@freedi/shared-types';
import { db } from '../../db';
import { commitInChunks } from '../orgAuth';
import { loadCallerUser } from '../orgStatements';
import {
	activityRef,
	demotableSubscribers,
	existingAdminSubscribers,
	linkActivityWrites,
	unlinkActivityWrites,
} from '../orgActivities';
import type { ProcessCaller } from './processAccess';
import type { LinkGrantPlan } from './resolveActivityRef';
import { isReferencedElsewhere, listOrgProcesses } from './processStore';

/**
 * The authority behind a stage reference.
 *
 * A stage reference to a statement or a survey the organization neither owns
 * nor already holds is only allowed once an `organizationActivities` record
 * (with `viaProcess: true`) and the admin subscriptions behind it exist. That is
 * what keeps `fn_studioSurveyStats`, the roster follow and exact give-back on
 * unlink working unchanged. Tables and Class references never come here.
 */

/**
 * Writes the link record + admin subscriptions for each plan that has none yet.
 * Idempotent: a plan whose record exists is skipped, so a retry after a failed
 * step 3 of a link costs nothing.
 */
export async function ensureProcessLinkRecords(
	organizationId: string,
	caller: ProcessCaller,
	admins: OrganizationMember[],
	plans: readonly LinkGrantPlan[],
): Promise<void> {
	const user = await loadCallerUser(caller.uid, caller.identity);
	const now = Date.now();
	const done = new Set<string>();

	for (const plan of plans) {
		const [head] = plan.statements;
		if (done.has(head.statementId)) continue;
		done.add(head.statementId);
		if ((await activityRef(organizationId, head.statementId).get()).exists) continue;

		const coveredIds = plan.statements.map((statement) => statement.statementId);
		const [held, progressSnaps] = await Promise.all([
			existingAdminSubscribers(
				coveredIds,
				admins.map((admin) => admin.userId),
			),
			db.getAll(...coveredIds.map((id) => db.collection(Collections.questionProgress).doc(id))),
		]);
		const hasProgress = new Set(progressSnaps.filter((snap) => snap.exists).map((snap) => snap.id));
		const grantedTo = admins
			.map((admin) => admin.userId)
			.filter((userId) => coveredIds.some((id) => !(held.get(id)?.has(userId) ?? false)));

		const activity: OrganizationActivity = {
			activityId: getOrganizationActivityId(organizationId, head.statementId),
			organizationId,
			statementId: head.statementId,
			statementTitle: head.statement,
			addedBy: caller.uid,
			addedByDisplayName: user.displayName,
			addedAt: now,
			lastUpdate: now,
			grantedTo,
			viaProcess: true,
		};
		if (plan.survey) {
			activity.surveyId = plan.survey.surveyId;
			activity.surveyTitle = plan.survey.title;
			activity.surveyQuestionIds = coveredIds;
		}

		await commitInChunks(
			linkActivityWrites({
				statements: plan.statements,
				organizationId,
				admins,
				activity,
				hasProgress,
				skipSubscriptionFor: held,
				now,
				// A stage link is not a card on the board.
				countAsBoardCard: false,
			}),
		);
	}
}

/**
 * Gives back what a stage link granted, once nothing in the organization
 * references the activity any more: demotes the admins the link promoted and
 * deletes the record. A record that is a real board card (no `viaProcess`) is
 * touched only when `includeBoardCard` says so (archiving the process whose top
 * it is), and a record another process still references never is.
 *
 * Runs AFTER the stage no longer holds the reference, so a reference never
 * outlives the authority behind it.
 */
export async function releaseProcessLinkRecord(
	organizationId: string,
	activityId: string,
	exceptProcessId: string,
	options: { includeBoardCard?: boolean; knownProcesses?: readonly StudioProcess[] } = {},
): Promise<boolean> {
	const snap = await activityRef(organizationId, activityId).get();
	if (!snap.exists) return false;
	const record = snap.data() as OrganizationActivity;
	const viaProcess = record.viaProcess === true;
	if (!viaProcess && !options.includeBoardCard) return false;

	const processes = options.knownProcesses ?? (await listOrgProcesses(organizationId));
	if (isReferencedElsewhere(processes, activityId, exceptProcessId)) return false;

	const covered = record.surveyQuestionIds ?? [activityId];
	const demote = await demotableSubscribers(covered, record.grantedTo ?? []);
	await commitInChunks(
		unlinkActivityWrites(organizationId, activityId, demote, Date.now(), {
			countAsBoardCard: !viaProcess,
		}),
	);

	return true;
}
