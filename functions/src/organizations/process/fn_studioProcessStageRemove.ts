import { onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v1';
import {
	StudioProcessStageRemoveRequestSchema,
	type StudioProcessStageRemoveResponse,
} from '@freedi/shared-types';
import { anchorActivityIds, loadProcessAnchor } from './processAccess';
import { PROCESS_CALLABLE_OPTIONS, runProcessCall } from './processCall';
import { releaseProcessLinkRecord } from './linkRecords';
import { listOrgProcesses, mutateProcess } from './processStore';
import { applyStageRemove } from './stageOps';

/**
 * Removes a stage. A stage that still holds activities is refused unless the
 * caller says to unlink them; unlinking gives back whatever a stage link
 * granted. Idempotent: a stage that is already gone is `removed: false`.
 */
export const fn_studioProcessStageRemove = onCall(
	PROCESS_CALLABLE_OPTIONS,
	async (request: CallableRequest<unknown>): Promise<StudioProcessStageRemoveResponse> =>
		runProcessCall(
			'studioProcess.stageRemove',
			request,
			StudioProcessStageRemoveRequestSchema,
			async (data) => {
				const { organizationId, processId, stageId } = data;
				const anchor = await loadProcessAnchor(organizationId, processId);
				const anchored = anchorActivityIds(anchor);

				const { result } = await mutateProcess(anchor, {
					now: Date.now(),
					mutate: (draft) =>
						applyStageRemove(draft, stageId, data.unlinkActivities === true, anchored),
					shouldWrite: (outcome) => outcome.removed,
				});

				// After the stage let go of them, so a reference never outlives its authority.
				const linkable = result.unlinked.filter((ref) => ref.kind !== 'tableAssignment');
				if (linkable.length > 0) {
					const processes = await listOrgProcesses(organizationId);
					for (const ref of linkable) {
						await releaseProcessLinkRecord(organizationId, ref.activityId, processId, {
							knownProcesses: processes,
						});
					}
				}

				logger.info('[fn_studioProcessStageRemove] Stage removed', {
					organizationId,
					processId,
					stageId,
					removed: result.removed,
					unlinked: result.unlinked.length,
				});

				return { removed: result.removed };
			},
		),
);
