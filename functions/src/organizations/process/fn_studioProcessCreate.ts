import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v1';
import {
	Collections,
	STUDIO_STAGE_ID_PATTERN,
	StudioProcessCreateRequestSchema,
	getStudioProcessDocId,
	type Organization,
	type StudioProcess,
	type StudioProcessCreateResponse,
} from '@freedi/shared-types';
import { db } from '../../db';
import { commitInChunks } from '../orgAuth';
import {
	buildTopQuestion,
	loadCallerUser,
	topQuestionWrites,
	type OrgStatementActor,
} from '../orgStatements';
import { loadOrgAdmins } from './processAccess';
import { PROCESS_CALLABLE_OPTIONS, runProcessCall } from './processCall';
import { finalizeProcess, processRef } from './processStore';
import { cleanText, nullToUndefined } from './requestHelpers';

/** Position of the process document in the batch: right after the top statement, so both land in one commit. */
const AFTER_TOP_STATEMENT = 1;

/**
 * Starts a process: the organization's top Statement and the process document,
 * written in one commit. A retry with the same client-minted `processId` finds
 * the document and returns it, so a dropped connection never makes two.
 */
export const fn_studioProcessCreate = onCall(
	PROCESS_CALLABLE_OPTIONS,
	async (request: CallableRequest<unknown>): Promise<StudioProcessCreateResponse> =>
		runProcessCall(
			'studioProcess.create',
			request,
			StudioProcessCreateRequestSchema,
			async (data, caller) => {
				const { organizationId } = data;
				const name = cleanText(data.name);
				const goal = cleanText(data.goal);
				if (!name) throw new HttpsError('invalid-argument', 'A process needs a name');
				if (!goal) throw new HttpsError('invalid-argument', 'A process needs a goal');

				const clientId = nullToUndefined(data.processId);
				if (clientId !== undefined && !STUDIO_STAGE_ID_PATTERN.test(clientId)) {
					throw new HttpsError('invalid-argument', 'Invalid process id');
				}
				const processId = clientId ?? db.collection(Collections.statements).doc().id;

				if (clientId !== undefined) {
					const existing = await processRef(organizationId, processId).get();
					if (existing.exists) return { processId };
					const taken = await db.collection(Collections.statements).doc(processId).get();
					if (taken.exists) {
						throw new HttpsError('already-exists', 'That process id is already in use');
					}
				}

				const orgSnap = await db.collection(Collections.organizations).doc(organizationId).get();
				if (!orgSnap.exists) throw new HttpsError('not-found', 'Organization not found');
				const organization = orgSnap.data() as Organization;

				const admins = await loadOrgAdmins(organizationId, caller);
				const user = await loadCallerUser(caller.uid, caller.identity);
				const actor: OrgStatementActor = {
					uid: caller.uid,
					user,
					member: { ...caller.member, email: user.email ?? '', displayName: user.displayName },
				};
				const now = Date.now();
				const statement = buildTopQuestion({
					statementId: processId,
					organization,
					actor,
					title: name,
					questionStatus: 'live',
				});

				const draft: StudioProcess = {
					processDocId: getStudioProcessDocId(organizationId, processId),
					organizationId,
					processId,
					name,
					goal,
					status: 'planning',
					stages: [],
					activityIds: [],
					createdBy: caller.uid,
					createdAt: now,
					lastUpdate: now,
					version: 0,
				};
				if (data.alreadyHappened === true) draft.alreadyHappened = true;
				const document = finalizeProcess(draft, now);

				const writes = topQuestionWrites({ statement, organizationId, admins, now });
				writes.splice(AFTER_TOP_STATEMENT, 0, (batch) =>
					batch.set(processRef(organizationId, processId), document),
				);
				await commitInChunks(writes);

				logger.info('[fn_studioProcessCreate] Process created', {
					organizationId,
					processId,
					alreadyHappened: data.alreadyHappened === true,
				});

				return { processId };
			},
		),
);
