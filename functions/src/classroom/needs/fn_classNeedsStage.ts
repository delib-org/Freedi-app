import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { functionConfig } from '@freedi/shared-types';
import type {
	ClassComparison,
	ClassNeedsGame,
	ClassNeedsStageRequest,
	ClassNeedsStageResponse,
} from '@freedi/shared-types';
import { db } from '../../db';
import { RATE_BUDGETS } from '../../config/rateBudgets';
import { assertWorkspaceAdmin, requireId, requireUid } from '../classroomAccess';
import { ClassroomError, toHttpsError } from '../classroomErrors';
import { enforceClassRateLimit } from '../classroomRateLimit';
import { readComparisons } from './compare/dealStore';
import { needsGameRef } from './engine/gameRef';
import { partAt } from './engine/partAt';
import { cleanRanked, picksOf, readChoices } from './pick/needChoices';

/** How many students have proposals to compare, and how many filled every need. */
async function comparing(
	firestore: Firestore,
	{ mainId, needsVersion }: ClassNeedsGame,
): Promise<{ dealt: number; done: number }> {
	const sets = (await readComparisons(firestore, mainId)).filter(
		(set) => set.needsVersion === needsVersion,
	);
	const isDone = ({ rows, placements = {} }: ClassComparison): boolean =>
		rows.every((needId) => needId in placements);

	return { dealt: sets.length, done: sets.filter(isDone).length };
}

/**
 * `classNeedsStage`: the numbers of the step on the teacher's screen that she may not read
 * herself. Totals only: who picked or placed what never leaves the server.
 */
export async function needsStage(
	firestore: Firestore,
	uid: string,
	req: ClassNeedsStageRequest,
): Promise<ClassNeedsStageResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	await assertWorkspaceAdmin(firestore, mainId, uid);
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');
	if (partAt(game).step.type === 'compare') {
		return { seq: game.seq, picking: 0, picked: 0, comparing: await comparing(firestore, game) };
	}
	const counts = (await readChoices(firestore, mainId))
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
