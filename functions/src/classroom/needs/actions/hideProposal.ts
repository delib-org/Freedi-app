import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import type { ClassGroupProposal, ClassNeedsResponse } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { withdrawFromDeal } from '../compare/deal';
import { partAt } from '../engine/partAt';
import { proposalRef } from '../proposals/proposalStore';
import { writeResults } from '../results/writeResults';
import { readGame } from '../seats/seatStore';

/** The teacher takes a group's proposal out of the comparison and the results, or puts it back. */
export async function hideProposal(
	firestore: Firestore,
	{ mainId, tableId, now }: { mainId: string; tableId: string; now: number },
	hidden: boolean,
): Promise<ClassNeedsResponse> {
	const ref = proposalRef(firestore, tableId);
	const game = await firestore.runTransaction(async (tx) => {
		const [latest, snap] = await Promise.all([readGame(tx, firestore, mainId), tx.get(ref)]);
		if ((snap.data() as ClassGroupProposal | undefined)?.mainId !== mainId) {
			throw new ClassroomError('not-found', 'This group has no proposal');
		}
		tx.update(ref, { hiddenAt: hidden ? now : FieldValue.delete() });

		return latest;
	});
	const { type } = partAt(game).step;
	if (hidden && type === 'compare') await withdrawFromDeal(firestore, game, tableId);
	if (type === 'results' && game.results) await writeResults(firestore, game, now);

	return { ok: true, seq: game.seq };
}
