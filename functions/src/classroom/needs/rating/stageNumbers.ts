import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_PART, finishedFirstSet, gaveOneFace, tallyRatings } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassNeedsRatingStage, RatingPoolEntry } from '@freedi/shared-types';
import { partAt } from '../engine/partAt';
import { tablesOf } from '../seats/seatStore';
import { roundOf } from './rateState';
import { activeOf, readPool, readRatings, seatsOf, studentRatings } from './ratingStore';

/**
 * The rating as the teacher's screen may know it (IA needs-consensus 6.4): who finished their
 * first set, how many ratings each proposal has, how many students gave one face to everything.
 * Never which face anyone gave.
 */

/** Groups the class rated before they improved, and how many of them sent another text since. */
function improvingOf(pool: readonly RatingPoolEntry[], active: readonly RatingPoolEntry[]) {
	const changed = active.filter(({ improved }) => improved);
	const tableIds = new Set(pool.map(({ tableId }) => tableId));

	return { groups: tableIds.size, sentNew: changed.length };
}

export async function ratingStage(
	firestore: Firestore,
	game: ClassNeedsGame,
): Promise<ClassNeedsRatingStage> {
	const { mainId } = game;
	const [pool, docs, tables] = await Promise.all([
		readPool(firestore, mainId),
		readRatings(firestore, mainId),
		tablesOf(firestore, mainId),
	]);
	const round = roundOf(game);
	const seats = seatsOf(tables);
	const active = activeOf(pool);
	const students = studentRatings(docs, seats);
	const counts = active.map((entry) => ({
		tableId: entry.tableId,
		n: tallyRatings(entry, students).n,
	}));
	const inPlay = new Set(active.map(({ key }) => key));
	const { key: partKey } = partAt(game).part;

	return {
		round,
		studentUids: [...seats.keys()],
		doneUids: docs
			.filter(({ uid }) => seats.has(uid))
			.filter(({ cards, ratings = {} }) => finishedFirstSet(cards, ratings, round) === true)
			.map(({ uid }) => uid),
		startedUids: docs
			.filter(({ cards, ratings = {} }) =>
				cards.some((card) => card.round === round && card.key in ratings),
			)
			.map(({ uid }) => uid),
		fewestRatings: counts.length > 0 ? Math.min(...counts.map(({ n }) => n)) : 0,
		ratingsByTable: Object.fromEntries(counts.map(({ tableId, n }) => [tableId, n])),
		sameFace: docs.filter(({ ratings = {} }) =>
			gaveOneFace(
				Object.entries(ratings)
					.filter(([key]) => inPlay.has(key))
					.map(([, face]) => face),
			),
		).length,
		...(partKey === NEEDS_PART.improve || partKey === NEEDS_PART.rateAgain
			? { improving: improvingOf(pool.proposals, active) }
			: {}),
	};
}
