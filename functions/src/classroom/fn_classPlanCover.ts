import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import { getStorage } from 'firebase-admin/storage';
import { functionConfig } from '@freedi/shared-types';
import type { ClassPlanCoverRequest, ClassPlanCoverResponse } from '@freedi/shared-types';
import { openAiCoverProvider, stubCoverProvider } from '../agora/libraryCoverProvider';
import { db } from '../db';
import { requireUid } from './classroomAccess';
import { ClassroomError, toHttpsError } from './classroomErrors';
import { runPlanCover } from './planCover';

/**
 * `classPlanCover` (owner of the plan): an AI picture for the plan's card on the teacher's screens,
 * from the teacher's own question and title, or no picture again. Students never read it.
 * Limit: CLASS_PLAN_COVERS_PER_DAY a plan a day. Cost: one image per paint (COVER_IMAGE.MODEL).
 * The emulator may paint a stub with AGORA_COVER_STUB=1, like the Agora library.
 */
const usesStub = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.AGORA_COVER_STUB === '1';

export const classPlanCover = onCall(
	{ region: functionConfig.region, timeoutSeconds: 180, memory: '512MiB' },
	async (request: CallableRequest<ClassPlanCoverRequest>): Promise<ClassPlanCoverResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			if (request.data?.action === 'paint' && !usesStub && !process.env.OPENAI_API_KEY) {
				throw new ClassroomError(
					'failed-precondition',
					'AI pictures are not configured',
					'not-configured',
				);
			}

			return await runPlanCover(
				db,
				{
					provider: usesStub ? stubCoverProvider : openAiCoverProvider,
					bucket: getStorage().bucket(),
					emulatorHost: process.env.FIREBASE_STORAGE_EMULATOR_HOST,
					now: Date.now,
				},
				uid,
				request.data,
			);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classPlanCover',
				userId: uid,
				metadata: { planId: request.data?.planId, action: request.data?.action },
			});
		}
	},
);
