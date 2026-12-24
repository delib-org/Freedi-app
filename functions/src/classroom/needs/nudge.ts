import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../classroomErrors';
import { advanceIfDue } from './engine/advance';
import { runOwedWork } from './engine/work';

export function requireIndex(value: unknown, name: string): number {
	if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
		throw new ClassroomError('invalid-argument', `${name} is required`);
	}

	return value;
}

/**
 * "The time is up": sent by the teacher's screen and by phones. The server decides from
 * the game doc, so it can move the class only when its clock says so. The call that moved
 * the class also runs the work owed, before it answers: a function has no time after that.
 */
export async function nudge(
	firestore: Firestore,
	mainId: string,
	expectedSeq: unknown,
	now: number,
): Promise<ClassNeedsResponse> {
	const result = await advanceIfDue(
		firestore,
		mainId,
		requireIndex(expectedSeq, 'expectedSeq'),
		now,
	);
	if (!result.game) throw new ClassroomError('not-found', 'Game not found');
	if (result.moved) await runOwedWork(firestore, result.game);
	else if (result.refusal === 'not-live') return { ok: false, reason: NEEDS_REFUSAL.notLive };
	else if (result.refusal === 'not-due') return { ok: false, reason: NEEDS_REFUSAL.notNow };

	return { ok: true, seq: result.game.seq };
}
