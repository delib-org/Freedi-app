import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { ClassNeedsGame, Statement } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { needsGameRef } from './gameRef';
import { isLive, partAt, waitsForTeacher } from './position';

/**
 * Refuses to take away a needs game the class is playing. Its step lives in the game doc,
 * so the lesson itself always reads "not started" and cannot answer this.
 */
export async function assertGameNotUnderWay(
	firestore: Firestore,
	tx: Transaction,
	main: Statement,
): Promise<void> {
	if (!main.statementSettings?.classGameKind) return;
	const snap = await tx.get(needsGameRef(firestore, main.statementId));
	const game = snap.data() as ClassNeedsGame | undefined;
	if (game && isLive(game) && !waitsForTeacher(partAt(game).part)) {
		throw new ClassroomError(
			'failed-precondition',
			'A game that is running cannot be removed',
			'lesson-running',
		);
	}
}
