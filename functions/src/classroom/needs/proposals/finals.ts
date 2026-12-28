import type { Firestore } from 'firebase-admin/firestore';
import {
	ENTRY_BY,
	NEEDS_REFUSAL,
	PROPOSAL_ENTRY,
	isReturned,
	usesRating,
} from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	ProposalBody,
	ProposalEntry,
} from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { logError } from '../../../utils/errorHandling';
import { writeLanguageFlag } from '../../languageFlags';
import { LANGUAGE_DEADLINE_MS, verdictOf } from '../language';
import type { LanguageCheck } from '../language';
import { proposalFormOf } from '../seams/resolve';
import { readGame } from '../seats/seatStore';
import { checkBody } from './checkBody';
import { askEntry } from './entry';
import { coverageOfSent, isInPlay, proposalRef, readProposals, writeSent } from './proposalStore';

/** The time to write is over: what each group has is its proposal. */

/**
 * A group that never sent takes part with its draft, when the draft could have been sent. In a
 * game that rates, so does a group whose draft differs from what it sent: the text on its screen
 * when the time ends is its proposal (IA needs-consensus 6.1).
 */
export function draftToTake(
	game: Pick<ClassNeedsGame, 'plan'>,
	{ sent, draft }: ClassGroupProposal,
): ProposalBody | null {
	if (!draft || (sent && !usesRating(game.plan))) return null;
	const form = proposalFormOf(game);
	const parsed = form.parse(draft, game.plan.rules);
	if (!parsed.ok) return null;

	return sent?.hash === form.hashOf(parsed.body) ? null : parsed.body;
}

const TOO_LONG = 'too-long';

/** Why a draft that differs from what was sent cannot count, when its length is why. */
function lengthProblem(game: ClassNeedsGame, { sent, draft }: ClassGroupProposal): string | null {
	if (!sent || !draft || !usesRating(game.plan)) return null;
	const parsed = proposalFormOf(game).parse(draft, game.plan.rules);

	return !parsed.ok && parsed.problem === TOO_LONG ? TOO_LONG : null;
}

/** The last sent text stands, and its group is told why what it wrote after did not count. */
async function markUnsent(
	firestore: Firestore,
	{ tableId, sent, unsent }: ClassGroupProposal,
	problem: string,
	now: number,
): Promise<void> {
	if (!sent || unsent?.problem === problem) return;
	await proposalRef(firestore, tableId).update({ unsent: { problem, at: now } });
}

/**
 * The entry check of a draft that would replace a sent text which counts, asked before it does:
 * half a sentence on the screen must not push out a good proposal. Null: nothing to lose.
 */
async function entryOfDraft(
	game: ClassNeedsGame,
	proposal: ClassGroupProposal,
	body: ProposalBody,
	now: number,
): Promise<ProposalEntry | null> {
	if (!proposal.sent || isReturned(proposal)) return null;
	const state = await askEntry(game, body);

	return { hash: proposalFormOf(game).hashOf(body), state, by: ENTRY_BY.ai, checkedAt: now };
}

async function takeDraft(
	firestore: Firestore,
	game: ClassNeedsGame,
	proposal: ClassGroupProposal,
	now: number,
	check: LanguageCheck,
): Promise<void> {
	const { mainId } = game;
	const { tableId, draftBy = '' } = proposal;
	const body = draftToTake(game, proposal);
	const tooLong = lengthProblem(game, proposal);
	if (tooLong) await markUnsent(firestore, proposal, tooLong, now);
	if (!body) return;
	const form = proposalFormOf(game);
	const text = form.textToModerate(body);
	const verdict = await verdictOf(check, text, LANGUAGE_DEADLINE_MS);
	if (verdict === 'offensive') {
		await writeLanguageFlag(firestore, {
			mainId,
			uid: draftBy,
			kind: 'proposal',
			text,
			maxLength: form.maxChars,
			now,
		});
		await markUnsent(firestore, proposal, NEEDS_REFUSAL.language, now);

		return;
	}
	const entry = await entryOfDraft(game, proposal, body, now);
	if (entry?.state === PROPOSAL_ENTRY.returned) {
		await markUnsent(firestore, proposal, PROPOSAL_ENTRY.returned, now);

		return;
	}
	await firestore.runTransaction(async (tx) => {
		const [latest, snap] = await Promise.all([
			readGame(tx, firestore, mainId),
			tx.get(proposalRef(firestore, tableId)),
		]);
		const current = snap.data() as ClassGroupProposal | undefined;
		// A group that sent, or wrote on, during the language check is read at the next close.
		const still = current && draftToTake(latest, current);
		if (!current || !still || form.hashOf(still) !== form.hashOf(body)) return;
		writeSent(tx, firestore, latest, current, {
			tableId,
			body,
			sentBy: draftBy,
			unchecked: verdict === 'unchecked',
			now,
		});
		if (entry) tx.update(proposalRef(firestore, tableId), { entry });
	});
}

export async function takeDrafts(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
	check: LanguageCheck = checkLanguage,
): Promise<void> {
	const proposals = await readProposals(firestore, game.mainId);
	await Promise.all(proposals.map((proposal) => takeDraft(firestore, game, proposal, now, check)));
}

/** Every proposal in play gets its coverage. One the AI cannot answer now stays without. */
export async function checkFinals(
	firestore: Firestore,
	game: ClassNeedsGame,
	now: number,
): Promise<void> {
	const proposals = (await readProposals(firestore, game.mainId)).filter(isInPlay);
	await Promise.all(
		proposals
			.filter((proposal) => !coverageOfSent(proposal, game.needsVersion))
			.map(async ({ tableId, sent: { body } }) => {
				try {
					await checkBody(firestore, game, { tableId, body, now });
				} catch (error) {
					logError(error, {
						operation: 'classroom.needs.checkFinals',
						statementId: game.mainId,
						metadata: { tableId },
					});
				}
			}),
	);
}
