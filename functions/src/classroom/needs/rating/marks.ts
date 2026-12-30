import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { missingCounts } from '@freedi/shared-types';
import type { ClassNeedsGame, ProposalMarks } from '@freedi/shared-types';
import { proposalRef, readProposals } from '../proposals/proposalStore';
import { tablesOf } from '../seats/seatStore';
import { activeOf, readPool, readRatings, seatsOf, studentRatings } from './ratingStore';

/**
 * What the class marked as missing, for each group, when the improve part opens (IA 6.3). On
 * the group's own proposal doc: its members and the teacher read it, no other group does. A
 * proposal that is not in play gets none: marks on a text the class does not see are not shown.
 */
export async function buildMarks(
	firestore: Firestore,
	{ mainId, needs }: ClassNeedsGame,
	now: number,
): Promise<void> {
	const [pool, docs, tables, proposals] = await Promise.all([
		readPool(firestore, mainId),
		readRatings(firestore, mainId),
		tablesOf(firestore, mainId),
		readProposals(firestore, mainId),
	]);
	const students = studentRatings(docs, seatsOf(tables));
	const needIds = needs.map(({ needId }) => needId);
	const inPlay = new Map(activeOf(pool).map((entry) => [entry.tableId, entry]));
	const write = firestore.batch();
	for (const { tableId, marks: before } of proposals) {
		const entry = inPlay.get(tableId);
		if (!entry && !before) continue;
		const marks: ProposalMarks | undefined = entry && {
			hash: entry.hash,
			counts: missingCounts(entry, students, needIds).counts,
			builtAt: now,
		};
		write.update(proposalRef(firestore, tableId), { marks: marks ?? FieldValue.delete() });
	}
	await write.commit();
}
