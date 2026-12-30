import type { Firestore } from 'firebase-admin/firestore';
import { CLASS_NEED_CHOICES_COLLECTION, NEEDS_STATE, needPoints } from '@freedi/shared-types';
import type { ClassNeedChoice, ClassNeedsGame } from '@freedi/shared-types';
import { withoutRetired } from '../../studentName';
import { changeGame } from '../engine/gameRef';

/** What the students picked, and what it makes of the needs. */

export async function readChoices(
	firestore: Firestore,
	mainId: string,
): Promise<ClassNeedChoice[]> {
	const { docs } = await firestore
		.collection(CLASS_NEED_CHOICES_COLLECTION)
		.where('mainId', '==', mainId)
		.get();

	const choices = docs.map((doc) => doc.data() as ClassNeedChoice);

	return withoutRetired(firestore, mainId, choices);
}

/** How many picks each student may make: one per place that has points. */
export const picksOf = ({ plan, needs }: Pick<ClassNeedsGame, 'plan' | 'needs'>): number =>
	Math.min(plan.rules.pickPoints.length, needs.length);

/** Known needs only, once each, no more than fit. */
export function cleanRanked(
	game: Pick<ClassNeedsGame, 'plan' | 'needs'>,
	ranked: readonly unknown[],
): string[] {
	const known = new Set(game.needs.map(({ needId }) => needId));

	return [...new Set(ranked)]
		.filter((id): id is string => typeof id === 'string' && known.has(id))
		.slice(0, picksOf(game));
}

/** Writes each need's points from the picks as they are now. May run again: a latecomer picks too. */
export async function countPoints({
	firestore,
	mainId,
	now,
}: {
	firestore: Firestore;
	mainId: string;
	now: number;
}): Promise<void> {
	const choices = await readChoices(firestore, mainId);
	await changeGame(firestore, mainId, now, (game) => {
		if (game.needs.length === 0) return { refusal: 'no-needs' };
		// The teacher went back meanwhile: nobody sees points while the class picks.
		if (game.needsState === NEEDS_STATE.open) return { refusal: 'open-again' };
		const { points } = needPoints(
			game.needs.map(({ needId }) => needId),
			choices,
			game.needsVersion,
			game.plan.rules.pickPoints,
		);

		return {
			change: { needs: game.needs.map((need) => ({ ...need, points: points[need.needId] })) },
		};
	});
}
