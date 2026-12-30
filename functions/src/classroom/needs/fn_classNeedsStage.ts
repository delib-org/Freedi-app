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
import { ratingStage } from './rating/stageNumbers';
import { tablesOf } from './seats/seatStore';

/** How many students have proposals to compare, how many filled every need, and who did not yet. */
async function comparing(
	firestore: Firestore,
	{ mainId, needsVersion }: ClassNeedsGame,
): Promise<NonNullable<ClassNeedsStageResponse['comparing']>> {
	const [stored, tables] = await Promise.all([
		readComparisons(firestore, mainId),
		tablesOf(firestore, mainId),
	]);
	const sets = stored.filter((set) => set.needsVersion === needsVersion);
	const isDone = ({ rows, placements = {} }: ClassComparison): boolean =>
		rows.every((needId) => needId in placements);

	const unfinished = sets.filter((set) => !isDone(set)).map(({ uid }) => uid);
	const dealtTo = new Set(sets.map(({ uid }) => uid));
	/** Seated and without proposals: the teacher must not read that everyone finished. */
	const withoutSet = tables
		.flatMap(({ memberUids }) => memberUids)
		.filter((uid) => !dealtTo.has(uid));

	return {
		dealt: sets.length,
		done: sets.length - unfinished.length,
		waitingUids: [...unfinished, ...withoutSet],
	};
}

/**
 * `classNeedsStage`: the numbers of the step on the teacher's screen that she may not read
 * herself. Totals, and who finished picking or comparing: what anyone picked or placed never
 * leaves the server.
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
	if (partAt(game).step.type === 'rate') {
		return { seq: game.seq, picking: 0, picked: 0, rating: await ratingStage(firestore, game) };
	}
	const choices = (await readChoices(firestore, mainId))
		.filter(({ needsVersion }) => needsVersion === game.needsVersion)
		.map(({ uid: student, ranked }) => ({ student, count: cleanRanked(game, ranked).length }))
		.filter(({ count }) => count > 0);
	const pickedUids = choices
		.filter(({ count }) => count === picksOf(game))
		.map(({ student }) => student);

	return {
		seq: game.seq,
		picking: choices.length,
		picked: pickedUids.length,
		pickedUids,
		pickingUids: choices.map(({ student }) => student),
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
