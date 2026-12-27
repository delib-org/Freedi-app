import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { ENTRY_BY, PROPOSAL_ENTRY, isReturned } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsResponse, ProposalEntry } from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { withdrawFromDeal } from '../compare/deal';
import { partAt } from '../engine/partAt';
import { proposalRef } from '../proposals/proposalStore';
import { refreshHands } from '../rating/handOut';
import { roundOf } from '../rating/rateState';
import { writeResults } from '../results/writeResults';
import { readGame } from '../seats/seatStore';

/** Her "put back" also lets in a text the entry check returned: the teacher's word beats the AI's. */
function letIn(proposal: ClassGroupProposal, now: number): { entry?: ProposalEntry } {
	if (!proposal.sent || !isReturned(proposal)) return {};
	const { hash } = proposal.sent;

	return { entry: { hash, state: PROPOSAL_ENTRY.ok, by: ENTRY_BY.teacher, checkedAt: now } };
}

/** The teacher takes a group's proposal out of the comparison and the results, or puts it back. */
export async function hideProposal(
	firestore: Firestore,
	{ mainId, tableId, now }: { mainId: string; tableId: string; now: number },
	hidden: boolean,
): Promise<ClassNeedsResponse> {
	const ref = proposalRef(firestore, tableId);
	const game = await firestore.runTransaction(async (tx) => {
		const [latest, snap] = await Promise.all([readGame(tx, firestore, mainId), tx.get(ref)]);
		const proposal = snap.data() as ClassGroupProposal | undefined;
		if (proposal?.mainId !== mainId) {
			throw new ClassroomError('not-found', 'This group has no proposal');
		}
		tx.update(ref, {
			hiddenAt: hidden ? now : FieldValue.delete(),
			...(hidden ? {} : letIn(proposal, now)),
		});

		return latest;
	});
	const { type } = partAt(game).step;
	if (hidden && type === 'compare') await withdrawFromDeal(firestore, game, tableId);
	// At the rating every hand follows at once: no student rates a text she took out.
	if (type === 'rate') await refreshHands(firestore, game, { round: roundOf(game), now });
	if (type === 'results' && game.results) await writeResults(firestore, game, now);

	return { ok: true, seq: game.seq };
}
