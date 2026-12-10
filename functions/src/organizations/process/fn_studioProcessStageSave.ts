import { onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v1';
import {
	StudioProcessStageSaveRequestSchema,
	type StudioProcessStageSaveResponse,
} from '@freedi/shared-types';
import { loadProcessAnchor } from './processAccess';
import { PROCESS_CALLABLE_OPTIONS, runProcessCall } from './processCall';
import { mutateProcess } from './processStore';
import { nullToUndefined } from './requestHelpers';
import { applyStageSave } from './stageOps';

/**
 * Creates or edits one stage. An absent field is unchanged, `null` clears.
 * The client may mint the stage id (optimistic UI, idempotent retry); the
 * server checks it and never reads `activities` from the request.
 */
export const fn_studioProcessStageSave = onCall(
	PROCESS_CALLABLE_OPTIONS,
	async (request: CallableRequest<unknown>): Promise<StudioProcessStageSaveResponse> =>
		runProcessCall(
			'studioProcess.stageSave',
			request,
			StudioProcessStageSaveRequestSchema,
			async (data, caller) => {
				const { organizationId, processId, stageId } = data;
				const anchor = await loadProcessAnchor(organizationId, processId);
				const now = Date.now();

				const { process, result } = await mutateProcess(anchor, {
					now,
					mutate: (draft) =>
						applyStageSave(draft, stageId, data.stage, nullToUndefined(data.position), {
							uid: caller.uid,
							now,
							organizationId,
							processId,
						}),
				});

				logger.info('[fn_studioProcessStageSave] Stage saved', {
					organizationId,
					processId,
					stageId,
					created: result.created,
				});

				return { stageId, version: process.version };
			},
		),
);
