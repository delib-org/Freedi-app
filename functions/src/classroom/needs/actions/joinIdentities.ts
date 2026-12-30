import type { Firestore } from 'firebase-admin/firestore';
import type { ClassNeedsGame, ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { needsGameRef } from '../engine/gameRef';
import { returnStudent } from './returnStudent';

/** Two identities of one student: everything moves from `heldUid` to `fromUid` (spec 2.5). */
export async function joinIdentities(
	firestore: Firestore,
	{ mainId, now }: { mainId: string; now: number },
	{ fromUid, heldUid }: { fromUid: string; heldUid: string },
): Promise<ClassNeedsResponse> {
	const reason = await returnStudent(firestore, { mainId, fromUid, heldUid, now });
	if (reason) return { ok: false, reason };
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');

	return { ok: true, seq: game.seq };
}
