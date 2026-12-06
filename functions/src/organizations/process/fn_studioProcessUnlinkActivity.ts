import { onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v1';
import {
	StudioProcessUnlinkActivityRequestSchema,
	type StudioProcessUnlinkActivityResponse,
} from '@freedi/shared-types';
import { anchorActivityIds, loadProcessAnchor } from './processAccess';
import { PROCESS_CALLABLE_OPTIONS, runProcessCall } from './processCall';
import { releaseProcessLinkRecord } from './linkRecords';
import { mutateProcess } from './processStore';
import { applyUnlink } from './stageOps';

/**
 * Takes one reference out of a stage. If a stage link made the authority behind
 * it and no other process of the organization still references the activity,
 * the authority is given back (admins demoted, record deleted). An activity
 * that belongs to the process's own top is detached, never re-derived as a
 * stage. Idempotent.
 */
export const fn_studioProcessUnlinkActivity = onCall(
	PROCESS_CALLABLE_OPTIONS,
	async (request: CallableRequest<unknown>): Promise<StudioProcessUnlinkActivityResponse> =>
		runProcessCall(
			'studioProcess.unlinkActivity',
			request,
			StudioProcessUnlinkActivityRequestSchema,
			async (data) => {
				const { organizationId, processId, stageId, activityId } = data;
				const anchor = await loadProcessAnchor(organizationId, processId);
				const anchored = anchorActivityIds(anchor);

				const { result: removedRef } = await mutateProcess(anchor, {
					now: Date.now(),
					mutate: (draft) => applyUnlink(draft, stageId, activityId, anchored),
					shouldWrite: (ref) => ref !== undefined,
				});
				if (!removedRef) return { removed: false };

				// After the stage let go of it, so a reference never outlives its authority.
				if (removedRef.kind !== 'tableAssignment') {
					await releaseProcessLinkRecord(organizationId, activityId, processId);
				}

				logger.info('[fn_studioProcessUnlinkActivity] Activity unlinked', {
					organizationId,
					processId,
					stageId,
					activityId,
				});

				return { removed: true };
			},
		),
);
