import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { consensusResults, countsFor, missingCounts } from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassProposalRatings,
	ProposalMarks,
	RatingPoolEntry,
	StudentRatings,
} from '@freedi/shared-types';
import { proposalRef, readProposals } from '../proposals/proposalStore';
import { tablesOf } from '../seats/seatStore';
import {
	activeOf,
	readPool,
	readRatings,
	seatsOf,
	studentRatings,
	studentsIn,
} from './ratingStore';

/** By the alphabet: the order they came in could tell who wrote which. */
function commentsOn(
	entry: RatingPoolEntry,
	docs: readonly ClassProposalRatings[],
	students: readonly StudentRatings[],
): string[] {
	const counted = new Set(
		students.filter((student) => countsFor(student, entry)).map(({ uid }) => uid),
	);

	return docs
		.filter(({ uid }) => counted.has(uid))
		.flatMap(({ comments = {} }) => comments[entry.key] ?? [])
		.sort();
}

/**
 * What the class said of each group's proposal, when the improve part opens (IA 6.3): its score,
 * the needs marked as missing, and the comments. On the group's own proposal doc: its members and
 * the teacher read it, no other group does. A proposal that is not in play gets none: marks on a
 * text the class does not see are not shown.
 */
export async function buildMarks(
	firestore: Firestore,
	{ mainId, needs, plan }: ClassNeedsGame,
	now: number,
): Promise<void> {
	const [pool, docs, tables, proposals] = await Promise.all([
		readPool(firestore, mainId),
		readRatings(firestore, mainId),
		tablesOf(firestore, mainId),
		readProposals(firestore, mainId),
	]);
	const seats = seatsOf(tables);
	const students = studentRatings(docs, seats);
	const needIds = needs.map(({ needId }) => needId);
	const active = activeOf(pool);
	const sizeOf = new Map(tables.map(({ tableId, memberUids }) => [tableId, memberUids.length]));
	// The same count as the podium's, on the faces so far.
	const { proposals: counted } = consensusResults({
		proposals: active.map(({ key, tableId }) => ({
			key,
			tableId,
			groupSize: sizeOf.get(tableId) ?? 0,
		})),
		students,
		studentCount: await studentsIn(firestore, mainId, seats.size),
		rules: plan.rules,
	});
	const scoreOf = new Map(counted.map((one) => [one.tableId, one]));
	const inPlay = new Map(active.map((entry) => [entry.tableId, entry]));
	const write = firestore.batch();
	for (const { tableId, marks: before } of proposals) {
		const entry = inPlay.get(tableId);
		if (!entry && !before) continue;
		const { n = 0, score } = scoreOf.get(tableId) ?? {};
		const marks: ProposalMarks | undefined = entry && {
			hash: entry.hash,
			counts: missingCounts(entry, students, needIds).counts,
			raters: n,
			...(score === undefined ? {} : { score }),
			comments: commentsOn(entry, docs, students),
			builtAt: now,
		};
		write.update(proposalRef(firestore, tableId), { marks: marks ?? FieldValue.delete() });
	}
	await write.commit();
}
