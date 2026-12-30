import type { Firestore } from 'firebase-admin/firestore';
import { ENTRY_BY, PROPOSAL_ENTRY, usesRating } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsGame, ProposalEntry } from '@freedi/shared-types';
import { logError } from '../../../utils/errorHandling';
import { checkEntry } from '../ai/entryCheck';
import type { EntryState } from '../ai/entryCheck';
import { proposalRef, readProposals } from './proposalStore';
import { teacherChecks } from './teacherCheck';

/**
 * The entry check of what a group sent, kept on its proposal (games that rate only). One answer
 * per sent text: the same text is not asked about twice, and the teacher's word is not asked over.
 */

/** The answer that stands for the text sent now, or null when it was not asked yet. */
export function entryOfSent({ sent, entry }: ClassGroupProposal): ProposalEntry | null {
	return sent && entry?.hash === sent.hash ? entry : null;
}

async function ask(game: ClassNeedsGame, proposal: ClassGroupProposal): Promise<EntryState> {
	const body = proposal.sent?.body;
	// Only words can lack a step: amounts are a step by themselves.
	if (body?.form !== 'text') return PROPOSAL_ENTRY.ok;

	return checkEntry({
		question: game.question,
		text: body.text,
		marksForTeacher: teacherChecks(game),
	});
}

/**
 * Checks the text a group sent, unless it has its answer. Returns what stands, or null for a
 * game that does not rate, a group that sent nothing, or a text that changed meanwhile.
 */
export async function enterSent(
	firestore: Firestore,
	game: ClassNeedsGame,
	tableId: string,
	now: number,
): Promise<string | null> {
	if (!usesRating(game.plan)) return null;
	const ref = proposalRef(firestore, tableId);
	const proposal = (await ref.get()).data() as ClassGroupProposal | undefined;
	if (!proposal?.sent) return null;
	const standing = entryOfSent(proposal);
	if (standing) return standing.state;
	const { hash } = proposal.sent;
	const state = await ask(game, proposal);

	return firestore.runTransaction(async (tx) => {
		const latest = (await tx.get(ref)).data() as ClassGroupProposal | undefined;
		if (latest?.sent?.hash !== hash) return null;
		const answered = entryOfSent(latest);
		if (answered) return answered.state;
		const entry: ProposalEntry = { hash, state, by: ENTRY_BY.ai, checkedAt: now };
		tx.update(ref, { entry });

		return state;
	});
}

/** Every sent text that has no answer yet gets one. A check that breaks leaves the text in. */
export async function enterFinals(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
): Promise<void> {
	if (!usesRating(game.plan)) return;
	const proposals = await readProposals(firestore, game.mainId);
	await Promise.all(
		proposals
			.filter((proposal) => proposal.sent && !entryOfSent(proposal))
			.map(async ({ tableId }) => {
				try {
					await enterSent(firestore, game, tableId, now);
				} catch (error) {
					logError(error, {
						operation: 'classroom.needs.enterFinals',
						statementId: game.mainId,
						metadata: { tableId },
					});
				}
			}),
	);
}
