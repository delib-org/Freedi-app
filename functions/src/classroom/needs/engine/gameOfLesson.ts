import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { ClassNeedsGame, Statement } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { needsGameRef, toUpdate } from './gameRef';
import { isLive } from './live';
import { partAt } from './partAt';
import { statusChange, waitsForTeacher } from './position';

/** The needs game inside the transactions of its lesson: pause, end, remove, delete. */

/** The lesson's game, or undefined for today's game (which costs no read). */
export async function readGameOf(
	firestore: Firestore,
	tx: Transaction,
	main: Statement,
): Promise<ClassNeedsGame | undefined> {
	if (!main.statementSettings?.classGameKind) return undefined;
	const snap = await tx.get(needsGameRef(firestore, main.statementId));

	return snap.data() as ClassNeedsGame | undefined;
}

/** Writes the lesson's new status onto its game, with what that does to the clock. */
export function writeGameStatus(
	firestore: Firestore,
	tx: Transaction,
	game: ClassNeedsGame,
	status: string,
	now: number,
): void {
	const change = { ...statusChange(game, status, now), updatedAt: now };
	tx.update(needsGameRef(firestore, game.mainId), toUpdate(change));
}

/**
 * Refuses to take away a needs game the class is playing. Its step lives in the game doc,
 * so the lesson itself always reads "not started" and cannot answer this.
 */
export async function assertGameNotUnderWay(
	firestore: Firestore,
	tx: Transaction,
	main: Statement,
): Promise<void> {
	const game = await readGameOf(firestore, tx, main);
	if (game && isLive(game) && !waitsForTeacher(partAt(game).part)) {
		throw new ClassroomError(
			'failed-precondition',
			'A game that is running cannot be removed',
			'lesson-running',
		);
	}
}
