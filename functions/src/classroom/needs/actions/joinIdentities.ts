import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassNeedsResponse,
	StatementSubscription,
} from '@freedi/shared-types';
import { subscriptionRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { isActiveStudent } from '../../studentName';
import { placeRef, sinceOf } from '../../studentPlace';
import { needsGameRef } from '../engine/gameRef';
import { returnStudent } from './returnStudent';

/**
 * The two identities by who has had a place first, or null when that cannot be told (a time is
 * unknown, or both are the same) or one of them already left. Nothing is guessed.
 */
async function byArrival(
	firestore: Firestore,
	mainId: string,
	uids: readonly [string, string],
): Promise<{ heldUid: string; fromUid: string } | null> {
	const [first, second] = await Promise.all(
		uids.map(async (uid) => {
			const [sub, place] = await Promise.all([
				subscriptionRef(firestore, mainId, uid).get(),
				placeRef(firestore, mainId, uid).get(),
			]);
			const isHere = isActiveStudent(sub.data() as StatementSubscription | undefined);

			return { uid, at: isHere ? sinceOf(place.data()) : undefined };
		}),
	);
	if (first.at === undefined || second.at === undefined || first.at === second.at) return null;
	const [held, from] = first.at < second.at ? [first, second] : [second, first];

	return { heldUid: held.uid, fromUid: from.uid };
}

/**
 * Two identities of one student (spec 2.5): the one that was there first keeps its name, group and
 * work, and the later one is the phone that goes on, whichever of them the teacher opened.
 */
export async function joinIdentities(
	firestore: Firestore,
	{ mainId, now }: { mainId: string; now: number },
	{ fromUid, heldUid }: { fromUid: string; heldUid: string },
): Promise<ClassNeedsResponse> {
	const pair = await byArrival(firestore, mainId, [fromUid, heldUid]);
	if (!pair) return { ok: false, reason: NEEDS_REFUSAL.noMatch };
	const reason = await returnStudent(firestore, { mainId, ...pair, now });
	if (reason) return { ok: false, reason };
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');

	return { ok: true, seq: game.seq };
}
