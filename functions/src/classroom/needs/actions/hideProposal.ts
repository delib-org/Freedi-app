import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { ENTRY_BY, PROPOSAL_ENTRY, isReturned } from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	ClassNeedsResponse,
	ProposalApproval,
	ProposalEntry,
} from '@freedi/shared-types';
import { ClassroomError } from '../../classroomErrors';
import { withdrawFromDeal } from '../compare/deal';
import { partAt } from '../engine/partAt';
import { proposalRef } from '../proposals/proposalStore';
import { isApprovalLate, teacherChecks } from '../proposals/teacherCheck';
import { letTextsIn, refreshHands } from '../rating/handOut';
import { roundOf, whyNotRating } from '../rating/rateState';
import { writeResults } from '../results/writeResults';
import { readGame } from '../seats/seatStore';

/**
 * Her "put back" also lets in a text the entry check returned: the teacher's word beats the AI's.
 * In a game with her check it approves the text too, unless the rating is ending.
 */
function letIn(
	game: ClassNeedsGame,
	proposal: ClassGroupProposal,
	now: number,
): { entry?: ProposalEntry; approved?: ProposalApproval } {
	if (!proposal.sent) return {};
	const { hash } = proposal.sent;
	const approves = teacherChecks(game) && !isApprovalLate(game, now);

	return {
		...(isReturned(proposal)
			? { entry: { hash, state: PROPOSAL_ENTRY.ok, by: ENTRY_BY.teacher, checkedAt: now } }
			: {}),
		...(approves ? { approved: { hash, at: now, by: ENTRY_BY.teacher } } : {}),
	};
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
			...(hidden ? {} : letIn(latest, proposal, now)),
		});

		return latest;
	});
	const { type } = partAt(game).step;
	if (hidden && type === 'compare') await withdrawFromDeal(firestore, game, tableId);
	// At the rating every hand follows at once: no student rates a text she took out.
	if (type === 'rate') {
		const at = { round: roundOf(game), now };
		if (teacherChecks(game) && !whyNotRating(game)) await letTextsIn(firestore, game, at);
		else await refreshHands(firestore, game, at);
	}
	if (type === 'results' && game.results) await writeResults(firestore, game, now);

	return { ok: true, seq: game.seq };
}
