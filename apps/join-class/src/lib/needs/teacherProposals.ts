import { isReturned } from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	ClassNeedsRatingStage,
	GameGroup,
} from '@freedi/shared-types';
import { isOutOfRating, sentNewText } from './proposalNotes';
import { isSameText, wordsOf } from './proposalView';

/** Pure: where each group's proposal stands, for the teacher's screens (IA needs-consensus 7). */

export type ProposalState = 'none' | 'sent' | 'returned' | 'unsent' | 'hidden';

/** The group wrote on after its send, and did not send that. */
export function hasUnsentChanges({ sent, draft }: ClassGroupProposal): boolean {
	return sent !== undefined && draft !== undefined && !isSameText(wordsOf(draft), sent.body);
}

/** One state for a group: what the teacher must know first. */
export function proposalStateOf(proposal: ClassGroupProposal | undefined): ProposalState {
	if (!proposal?.sent) return 'none';
	if (proposal.hiddenAt !== undefined) return 'hidden';
	if (isReturned(proposal)) return 'returned';

	return hasUnsentChanges(proposal) ? 'unsent' : 'sent';
}

export const PROPOSAL_STATE_KEY: Record<ProposalState, string> = {
	none: 'needs.sheet.no_text',
	sent: 'needs.stage.group_sent',
	returned: 'needs.sheet.not_proposal',
	unsent: 'needs.ours.unsent',
	hidden: 'needs.stage.hidden',
};

export interface ProposalCounts {
	groups: number;
	sent: number;
	/** "Not a proposal yet". */
	returned: number;
	/** Sent, and changed since. */
	unsent: number;
}

/** The class in numbers: no group is named beside one. */
export function proposalCounts(
	groups: readonly GameGroup[],
	proposals: readonly ClassGroupProposal[],
): ProposalCounts {
	const byTable = new Map(proposals.map((proposal) => [proposal.tableId, proposal]));
	const all = groups.flatMap(({ tableId }) => byTable.get(tableId) ?? []);

	return {
		groups: groups.length,
		sent: all.filter(({ sent }) => sent !== undefined).length,
		returned: all.filter(isReturned).length,
		unsent: all.filter(hasUnsentChanges).length,
	};
}

export interface ImprovingCounts {
	/** Groups whose text the class rated, or that sent one since. */
	groups: number;
	/** Of them, how many sent another text than the one the class marked. */
	sentNew: number;
}

/**
 * The improve part in numbers, from the texts the teacher's screen holds: a new text counts the
 * moment it is sent, not at the server's next count.
 */
export function improvingCounts(
	game: Pick<ClassNeedsGame, 'groups' | 'enteredAt'>,
	proposals: readonly ClassGroupProposal[],
): ImprovingCounts {
	const tableIds = new Set(game.groups.map(({ tableId }) => tableId));
	const ours = proposals.filter(({ tableId }) => tableIds.has(tableId));
	const sentNew = ours.filter((proposal) => sentNewText(proposal, game));
	const marked = ours.filter(
		(proposal) =>
			!sentNew.includes(proposal) &&
			!isOutOfRating(proposal) &&
			(proposal.marks?.builtAt ?? -1) >= (game.enteredAt ?? 0),
	);

	return { groups: sentNew.length + marked.length, sentNew: sentNew.length };
}

/** "3 groups: …" or "1 group: …": the key and its number, or null for none. */
export function countLine(key: string, k: number): { key: string; k: number } | null {
	if (k <= 0) return null;

	return { key: k === 1 ? `${key}_one` : key, k };
}

/** Where the class stands in rating: who finished a first set, and the fewest ratings of a proposal. */
export function ratedLine(rating: ClassNeedsRatingStage | null | undefined): {
	key: string;
	params: Record<'k' | 'n' | 'j', number | string>;
} {
	const fewest = rating?.fewestRatings;

	return {
		key: fewest === 1 ? 'needs.status.rated_one' : 'needs.status.rated',
		params: {
			k: rating?.doneUids.length ?? '…',
			n: rating?.studentUids.length ?? '…',
			j: fewest ?? '…',
		},
	};
}

export interface MarkCount {
	needId: string;
	text: string;
	students: number;
}

/** What the class marked as missing in one proposal, the most marked first. Numbers only. */
export function markCounts(
	proposal: ClassGroupProposal | undefined,
	needs: readonly { needId: string; text: string }[],
): MarkCount[] {
	const counts = proposal?.marks?.counts ?? {};

	return needs
		.map(({ needId, text }) => ({ needId, text, students: counts[needId] ?? 0 }))
		.filter(({ students }) => students > 0)
		.sort((a, b) => b.students - a.students);
}
