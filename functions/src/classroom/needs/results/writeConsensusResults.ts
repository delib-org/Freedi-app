import type { Firestore } from 'firebase-admin/firestore';
import { Collections, RESULTS_BASIS, consensusResults, studentCountOf } from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ConsensusResult,
	NeedsResults,
	RatingPoolEntry,
	Statement,
} from '@freedi/shared-types';
import { syncPool } from '../rating/pool';
import { activeOf, readRatings, seatsOf, studentRatings } from '../rating/ratingStore';
import { tablesOf } from '../seats/seatStore';

/**
 * The results of a game that rates (IA needs-consensus 6.7): the Freedi consensus score of each
 * proposal in play, from the faces its current text got. The maths is in shared-types.
 */

/** Students in the game: the lesson's own count, and never fewer than are seated. */
async function studentsIn(firestore: Firestore, mainId: string, seated: number): Promise<number> {
	const lesson = (await firestore.collection(Collections.statements).doc(mainId).get()).data() as
		| Statement
		| undefined;

	return Math.max(seated, lesson ? (studentCountOf(lesson) ?? 0) : 0);
}

function asResults(
	counted: ConsensusResult,
	active: readonly RatingPoolEntry[],
	{ students, needsVersion, now }: { students: number; needsVersion: number; now: number },
): NeedsResults {
	const { proposals, outcome, winnerIds, leadingIds, goal, minRatings } = counted;
	const onTop = [...winnerIds, ...leadingIds];

	const ratedOf = new Map(active.map(({ tableId, body }) => [tableId, body]));

	return {
		basis: RESULTS_BASIS.consensus,
		order: proposals
			.filter(({ ranked }) => ranked)
			.map(({ tableId, score = 0 }, i) => ({ tableId, place: i + 1, score, cover: 0 })),
		winnerIds,
		winners: active
			.filter(({ tableId }) => onTop.includes(tableId))
			.map(({ tableId, body }) => ({ tableId, body })),
		champions: {},
		goal: { share: goal.score, best: goal.best ?? 0, reached: goal.reached },
		consensus: {
			outcome,
			leadingIds,
			proposals: proposals.map((one) => ({ ...one, body: ratedOf.get(one.tableId) })),
			minRatings,
			students,
		},
		computedAt: now,
		needsVersion,
	};
}

export async function consensusResultsOf(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
): Promise<NeedsResults> {
	const { mainId, needsVersion, plan } = game;
	const [pool, docs, tables] = await Promise.all([
		// The proposals as they are now: the teacher may have hidden one a moment ago.
		syncPool(firestore, game, now),
		readRatings(firestore, mainId),
		tablesOf(firestore, mainId),
	]);
	const seats = seatsOf(tables);
	const students = await studentsIn(firestore, mainId, seats.size);
	const sizeOf = new Map(tables.map(({ tableId, memberUids }) => [tableId, memberUids.length]));
	const active = activeOf(pool);
	const counted = consensusResults({
		proposals: active.map(({ key, tableId }) => ({
			key,
			tableId,
			groupSize: sizeOf.get(tableId) ?? 0,
		})),
		students: studentRatings(docs, seats),
		studentCount: students,
		rules: plan.rules,
	});

	return asResults(counted, active, { students, needsVersion, now });
}
