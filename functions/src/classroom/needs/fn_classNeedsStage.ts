import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { functionConfig } from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassNeedsStageRequest,
	ClassNeedsStageResponse,
} from '@freedi/shared-types';
import { db } from '../../db';
import { RATE_BUDGETS } from '../../config/rateBudgets';
import { assertWorkspaceAdmin, requireId, requireUid } from '../classroomAccess';
import { ClassroomError, toHttpsError } from '../classroomErrors';
import { enforceClassRateLimit } from '../classroomRateLimit';
import { needsGameRef } from './engine/gameRef';
import { cleanRanked, picksOf, readChoices } from './pick/needChoices';

/**
 * `classNeedsStage`: the numbers of the step on the teacher's screen that she may not read
 * herself. Totals only: who picked what never leaves the server.
 */
export async function needsStage(
	firestore: Firestore,
	uid: string,
	req: ClassNeedsStageRequest,
): Promise<ClassNeedsStageResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	await assertWorkspaceAdmin(firestore, mainId, uid);
	const [snap, choices] = await Promise.all([
		needsGameRef(firestore, mainId).get(),
		readChoices(firestore, mainId),
	]);
	const game = snap.data() as ClassNeedsGame | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');
	const counts = choices
		.filter(({ needsVersion }) => needsVersion === game.needsVersion)
		.map(({ ranked }) => cleanRanked(game, ranked).length)
		.filter((count) => count > 0);

	return {
		seq: game.seq,
		picking: counts.length,
		picked: counts.filter((count) => count === picksOf(game)).length,
	};
}

export const classNeedsStage = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassNeedsStageRequest>): Promise<ClassNeedsStageResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classNeedsStage,
				uid,
				request.data?.mainId,
				'mainId',
			);

			return await needsStage(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classNeedsStage',
				userId: uid,
				statementId: request.data?.mainId,
			});
		}
	},
);
