import { onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v1';
import {
	Collections,
	StudioProcessUpdateRequestSchema,
	type StudioProcessUpdateResponse,
} from '@freedi/shared-types';
import { db } from '../../db';
import { loadProcessAnchor } from './processAccess';
import { PROCESS_CALLABLE_OPTIONS, runProcessCall } from './processCall';
import { applyProcessPatch } from './processOps';
import { releaseProcessLinkRecord } from './linkRecords';
import { mutateProcess } from './processStore';
import { nullToUndefined } from './requestHelpers';

/**
 * Head edits: name, goal, end / reopen, reorder, archive. Archiving a process
 * the organization owns hides its top question; archiving one it linked gives
 * the link back (unless another process still references it).
 */
export const fn_studioProcessUpdate = onCall(
	PROCESS_CALLABLE_OPTIONS,
	async (request: CallableRequest<unknown>): Promise<StudioProcessUpdateResponse> =>
		runProcessCall(
			'studioProcess.update',
			request,
			StudioProcessUpdateRequestSchema,
			async (data) => {
				const { organizationId, processId, patch } = data;
				const anchor = await loadProcessAnchor(organizationId, processId);
				const archived = nullToUndefined(patch.archived);
				const now = Date.now();

				const { process } = await mutateProcess(anchor, {
					now,
					mutate: (draft) => applyProcessPatch(draft, patch, now),
					alsoWrite:
						anchor.owned && archived !== undefined
							? (tx) =>
									tx.update(db.collection(Collections.statements).doc(processId), {
										hide: archived,
										lastUpdate: now,
									})
							: undefined,
				});

				if (archived === true && !anchor.owned) {
					await releaseProcessLinkRecord(organizationId, processId, processId, {
						includeBoardCard: true,
					});
				}

				logger.info('[fn_studioProcessUpdate] Process updated', {
					organizationId,
					processId,
					version: process.version,
					archived,
				});

				return { version: process.version };
			},
		),
);
