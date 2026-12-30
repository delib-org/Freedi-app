import { NEEDS_REFUSAL, countWords, isReturned } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeed, ClassNeedsGame } from '@freedi/shared-types';
import { isSameText, maxWordsOf } from './proposalView';

/**
 * Pure: what a group must know about its text in a game that rates (IA needs-consensus 6.1,
 * 6.3): changes that were not sent, a text the entry check returned, and which text the class
 * gets when the time ends. The same lines for the one who writes and for those who read.
 */

/** In the last seconds the screen says which text the class will get. */
export const LATEST_TEXT_MS = 30_000;

export type LatestText = 'counts' | 'tooLong';

export interface ProposalNotes {
	/** The text on screen differs from what was sent. */
	unsent: boolean;
	/** "Not a proposal yet": the text that is sent has no real step. */
	notYet: boolean;
	/** Close to the end: what is written here will count, or it is too long to count. */
	latest: LatestText | null;
}

export interface NotesInput {
	proposal: ClassGroupProposal | null | undefined;
	/** The text on screen. */
	text: string;
	game: Pick<ClassNeedsGame, 'plan'>;
	/** What is left of the part, in ms. */
	leftMs: number;
}

export function proposalNotes({ proposal, text, game, leftMs }: NotesInput): ProposalNotes {
	const sent = proposal?.sent;
	const words = countWords(text);
	const same = isSameText(text, sent?.body);
	const differs = words > 0 && !same;
	const closing = leftMs > 0 && leftMs <= LATEST_TEXT_MS && differs;
	const fits = words <= maxWordsOf(game);

	return {
		unsent: sent !== undefined && differs,
		notYet: same && proposal !== null && proposal !== undefined && isReturned(proposal),
		latest: closing ? latestOf(fits, sent !== undefined) : null,
	};
}

/** A text that is too long is never cut: what was sent stands, when something was. */
function latestOf(fits: boolean, hasSent: boolean): LatestText | null {
	if (fits) return 'counts';

	return hasSent ? 'tooLong' : null;
}

/** The i18n keys of the notes, the most urgent first. */
export function noteKeys({ unsent, notYet, latest }: ProposalNotes): string[] {
	const closing = latest
		? [latest === 'counts' ? 'needs.ours.latest_counts' : 'needs.ours.latest_too_long']
		: [];

	return [
		...closing,
		...(notYet ? ['needs.ours.not_proposal'] : []),
		...(unsent && !latest ? ['needs.ours.unsent'] : []),
	];
}

/**
 * The class does not rate this group's text now: never sent, returned, hidden by the teacher,
 * or (`teacherCheck`) none of its texts was let through by her.
 */
export function isOutOfRating(
	proposal: ClassGroupProposal | null | undefined,
	teacherCheck = false,
): boolean {
	if (!proposal?.sent || (teacherCheck && !proposal.approved)) return true;

	return proposal.hiddenAt !== undefined || isReturned(proposal);
}

/** When time ended, what the group wrote after its send was too long to count. */
export function leftTooLong(proposal: ClassGroupProposal | null | undefined): boolean {
	const { sent, unsent } = proposal ?? {};

	return (
		sent !== undefined && unsent?.problem === NEEDS_REFUSAL.tooLong && unsent.at >= sent.sentAt
	);
}

export interface MarkRow {
	need: ClassNeed;
	students: number;
}

export interface ClassMarks {
	/** The server has not counted yet. */
	pending: boolean;
	/** Most marked first; a need nobody marked is not listed. */
	rows: MarkRow[];
	/** Students who rated it; null in a game counted before this was kept. */
	raters: number | null;
	/** -1..1, as on the podium; null when too few rated it. */
	score: number | null;
	/** What classmates wrote would make it better, without names. */
	comments: readonly string[];
}

/**
 * What the class marked as missing in this group's proposal, or null when it has no panel (its
 * text is out of the rating). Marks of an earlier pass through the step are not shown as today's.
 */
export function classMarks(
	proposal: ClassGroupProposal | null | undefined,
	game: Pick<ClassNeedsGame, 'needs' | 'enteredAt'> & Partial<Pick<ClassNeedsGame, 'plan'>>,
): ClassMarks | null {
	const { marks } = proposal ?? {};
	const isFresh = marks !== undefined && marks.builtAt >= (game.enteredAt ?? 0);
	if (!isFresh) {
		const isOut = isOutOfRating(proposal, game.plan?.rules.teacherCheck);

		return isOut ? null : { pending: true, rows: [], raters: null, score: null, comments: [] };
	}
	const rows = game.needs
		.map((need) => ({ need, students: marks.counts[need.needId] ?? 0 }))
		.filter(({ students }) => students > 0)
		.sort((a, b) => b.students - a.students);

	const { raters = null, score = null, comments = [] } = marks;

	return { pending: false, rows, raters, score, comments };
}

/** In the improve part: the group sent another text than the one the class marked. */
export function sentNewText(
	proposal: ClassGroupProposal | null | undefined,
	{ enteredAt = 0 }: Pick<ClassNeedsGame, 'enteredAt'>,
): boolean {
	const { sent, marks } = proposal ?? {};

	return sent !== undefined && sent.sentAt >= enteredAt && marks?.hash !== sent.hash;
}
