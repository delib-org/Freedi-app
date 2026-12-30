import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import {
	CLASS_OWN_QUESTIONS_COLLECTION,
	NEEDS_REFUSAL,
	choicesOf,
	groupGameOf,
	guidingRoundOf,
} from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassOwnQuestion,
	ClassTable,
	GroupChoice,
	NeedsRefusal,
} from '@freedi/shared-types';
import { tableRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { lostTheRace, needsGameRef } from '../engine/gameRef';

/**
 * The one way a group's question changes: a write that succeeds only on the table it read, as with
 * the game doc. Of two students who tap together one gets through; the other looks again and
 * finds the group has its question.
 */

export function ownQuestionRef(firestore: Firestore, questionId: string): DocumentReference {
	return firestore.collection(CLASS_OWN_QUESTIONS_COLLECTION).doc(questionId);
}

/** What the group's choice becomes, with the doc that says who wrote it. */
export type ChoiceDecision =
	| { choice: GroupChoice; own?: ClassOwnQuestion; hides?: string }
	/** `null`: it already is as asked. */
	| { refusal: NeedsRefusal | null };

export type DecideChoice = (game: ClassNeedsGame, table: ClassTable) => ChoiceDecision;

/** Everybody of a group may tap at once, and a seat may change meanwhile. */
const MAX_LOOKS = 8;

export async function changeChoice(
	firestore: Firestore,
	{ mainId, tableId, now }: { mainId: string; tableId: string; now: number },
	decide: DecideChoice,
): Promise<{ game: ClassNeedsGame; refusal: NeedsRefusal | null }> {
	const ref = tableRef(firestore, tableId);

	for (let look = 1; ; look++) {
		const [gameSnap, snap] = await Promise.all([needsGameRef(firestore, mainId).get(), ref.get()]);
		const game = gameSnap.data() as ClassNeedsGame | undefined;
		const table = snap.data() as ClassTable | undefined;
		if (!game) throw new ClassroomError('not-found', 'Game not found');
		if (!table || table.mainId !== mainId) {
			throw new ClassroomError('not-found', 'This group does not exist');
		}
		// A group that goes at its own pace may be a round ahead of the class.
		const atGroup = groupGameOf(game, table, now);
		const decision = decide(atGroup, table);
		if ('refusal' in decision) return { game, refusal: decision.refusal };
		const place = guidingRoundOf(atGroup);
		if (!place || !game.guiding) return { game, refusal: NEEDS_REFUSAL.notNow };
		const batch = firestore.batch();
		batch.update(
			ref,
			{
				guiding: {
					visit: game.guiding.visit,
					rounds: { ...choicesOf(game, table), [place.round]: decision.choice },
				},
				updatedAt: now,
			},
			{ lastUpdateTime: snap.updateTime },
		);
		if (decision.own) batch.set(ownQuestionRef(firestore, decision.own.questionId), decision.own);
		if (decision.hides) batch.update(ownQuestionRef(firestore, decision.hides), { hiddenAt: now });
		try {
			await batch.commit();

			return { game, refusal: null };
		} catch (error) {
			if (!lostTheRace(error) || look >= MAX_LOOKS) throw error;
		}
	}
}
