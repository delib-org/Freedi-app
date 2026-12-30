import {
	CLASS_NEED_CHOICES_COLLECTION,
	NEEDS_PART,
	NEEDS_STATE,
	needsStudentDocId,
} from '@freedi/shared-types';
import type { ClassNeedChoice, ClassNeedsGame } from '@freedi/shared-types';
import { isSeatMoved } from '../classroom/seatMoved';
import { db, doc, setDoc } from '../firebase';
import { captureException } from '../sentry';
import { getUserState } from '../user';
import { partAt } from './gameState';

/** How many needs each student picks: one for each place that has points. */
export const picksOf = ({ plan, needs }: Pick<ClassNeedsGame, 'plan' | 'needs'>): number =>
	Math.min(plan.rules.pickPoints.length, needs.length);

export const isPickOpen = (game: ClassNeedsGame): boolean =>
	game.needsState === NEEDS_STATE.open && partAt(game)?.key === NEEDS_PART.pick;

/** Saves this student's picks. The rules take them only while the class picks. */
export async function saveMyPicks(
	{ mainId, needsVersion }: Pick<ClassNeedsGame, 'mainId' | 'needsVersion'>,
	ranked: string[],
): Promise<void> {
	const uid = getUserState().user?.uid;
	if (!uid) throw new Error('No signed-in student');
	if (isSeatMoved()) return;
	const now = Date.now();
	const choice: ClassNeedChoice = { mainId, uid, ranked, needsVersion, updatedAt: now };
	try {
		// Merged: a latecomer's doc carries the server's mark, which no phone may remove.
		await setDoc(doc(db, CLASS_NEED_CHOICES_COLLECTION, needsStudentDocId(mainId, uid)), choice, {
			merge: true,
		});
	} catch (error) {
		captureException(error, { operation: 'needs.saveMyPicks', mainId });
		throw error;
	}
}
