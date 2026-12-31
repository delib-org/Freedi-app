import type { Firestore } from 'firebase-admin/firestore';
import {
	NEEDS_GAME_STATUS,
	NEEDS_REFUSAL,
	Role,
	STUDENT_NAME_MAX_LENGTH,
} from '@freedi/shared-types';
import type { ClassNeedsGame, ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { updateClassStudentCount } from '../../classStudentCount';
import { cleanName, isActiveStudent } from '../../studentName';
import { writeName } from '../../writeName';
import { needsGameRef } from '../engine/gameRef';

/** The teacher fixes a student's name. */
export async function renameStudent(
	firestore: Firestore,
	{ mainId, now }: { mainId: string; now: number },
	{ uid, name }: { uid: string; name: string },
): Promise<ClassNeedsResponse> {
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');
	if (game.status === NEEDS_GAME_STATUS.ended) return { ok: false, reason: NEEDS_REFUSAL.notLive };
	const fixed = cleanName(name);
	if (!fixed) {
		const isLong = typeof name === 'string' && name.trim().length > STUDENT_NAME_MAX_LENGTH;

		return { ok: false, reason: isLong ? NEEDS_REFUSAL.tooLong : NEEDS_REFUSAL.empty };
	}

	try {
		await writeName(firestore, {
			mainId,
			uid,
			name: fixed,
			now,
			check: (sub) => {
				if (!isActiveStudent(sub) || sub?.role !== Role.member) {
					throw new ClassroomError('not-found', 'This student is not in the lesson', 'no-match');
				}
			},
		});
	} catch (error) {
		if (error instanceof ClassroomError && error.reason === 'name-taken') {
			return { ok: false, reason: NEEDS_REFUSAL.nameTaken };
		}
		if (error instanceof ClassroomError && error.reason === 'no-match') {
			return { ok: false, reason: NEEDS_REFUSAL.noMatch };
		}
		throw error;
	}
	await updateClassStudentCount(firestore, mainId);

	return { ok: true, seq: game.seq };
}
