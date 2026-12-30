import {
	APPROVE_CUTOFF_MS,
	ENTRY_BY,
	NEEDS_PART,
	PROPOSAL_ENTRY,
	isReturned,
	remaining,
	wasSentBack,
} from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsGame, ProposalEntry } from '@freedi/shared-types';
import { partAt } from '../engine/partAt';
import { isInPlay } from './proposalStore';

/**
 * The teacher's check (IA needs-after-doron 2.4): in a 'teacherCheck' game no text reaches the
 * class before she lets it. The entry check only marks what she reads.
 */

export const teacherChecks = ({ plan }: Pick<ClassNeedsGame, 'plan'>): boolean =>
	plan.rules.teacherCheck === true;

/** She let through the text that is sent now. */
export const isApproved = ({ sent, approved }: ClassGroupProposal): boolean =>
	sent !== undefined && approved?.hash === sent.hash;

/** The text sent now may reach the class. */
export const isLetIn = (
	game: Pick<ClassNeedsGame, 'plan'>,
	proposal: ClassGroupProposal,
): boolean => isInPlay(proposal) && (!teacherChecks(game) || isApproved(proposal));

/**
 * What the bar's press approves: passed the check, she has not decided on it, and she never
 * sent this group's proposal back.
 */
export function awaitsBarPress(proposal: ClassGroupProposal): boolean {
	const { sent, entry, hiddenAt, uncheckedAt } = proposal;
	if (!sent || hiddenAt !== undefined || uncheckedAt !== undefined || isApproved(proposal)) {
		return false;
	}

	if (isReturned(proposal) || wasSentBack(proposal)) return false;

	return entry?.hash === sent.hash && entry.state === PROPOSAL_ENTRY.ok;
}

/** The rating is ending, or over: the class keeps the texts it has. */
export function isApprovalLate(game: ClassNeedsGame, now: number): boolean {
	const rating = game.plan.steps.findIndex((step) => step.type === 'rate');
	if (game.stepIndex !== rating) return rating >= 0 && game.stepIndex > rating;

	return (
		partAt(game).part.key === NEEDS_PART.rateAgain && remaining(game.clock, now) < APPROVE_CUTOFF_MS
	);
}

/** Her word on one text, over what the entry check said. */
export const teacherEntry = (hash: string, state: string, now: number): ProposalEntry => ({
	hash,
	state,
	by: ENTRY_BY.teacher,
	checkedAt: now,
});
