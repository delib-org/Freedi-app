import type { Firestore } from 'firebase-admin/firestore';
import { Role, rateBatchOf } from '@freedi/shared-types';
import type { ClassNeedsGame, StatementSubscription } from '@freedi/shared-types';
import { subscriptionRef } from '../../classroomAccess';
import { needsGameRef } from '../engine/gameRef';
import { handRatingSet, refreshHands } from './handOut';
import { isRatingStep, roundOf, whyNotRating } from './rateState';

/**
 * A student who got a seat while the class is at the rating: a latecomer, or one the teacher
 * moved (IA needs-consensus 6.6). Their hand loses the proposal of the group they sit in now,
 * and in a rating part a student who holds nothing gets a first set. Asking twice changes nothing.
 */
export async function seatAtRating(
	firestore: Firestore,
	mainId: string,
	uid: string,
	now: number,
): Promise<void> {
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame | undefined;
	if (!game || !isRatingStep(game)) return;
	const round = roundOf(game);
	await refreshHands(firestore, game, { round, now, onlyUid: uid });
	if (whyNotRating(game)) return;
	const sub = (await subscriptionRef(firestore, mainId, uid).get()).data() as
		| StatementSubscription
		| undefined;
	if (sub?.role !== Role.member) return;
	await handRatingSet(firestore, {
		mainId,
		uid,
		tableId: sub.tableId ?? null,
		round,
		batchSize: rateBatchOf(game.plan.rules),
		now,
	});
}
