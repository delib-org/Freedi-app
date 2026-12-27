import {
	NEEDS_PEN_IDLE_MS,
	NEEDS_PROPOSAL_MAX_WORDS,
	comparableBody,
	coverScore,
	textBody,
	textToModerate,
} from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeed,
	ClassNeedsGame,
	ClassTable,
	Coverage,
	ProposalBody,
} from '@freedi/shared-types';
import { weightsOf } from './priority';

/** Pure: a group's proposal as a phone and the teacher's screen read it. */

/** `left`: its holder saved nothing for a while, so another member may take it. */
export type Pen = 'mine' | 'free' | 'held' | 'left';

export function penOf(
	{ writerUid }: Pick<ClassTable, 'writerUid'>,
	proposal: ClassGroupProposal | null | undefined,
	uid: string | undefined,
	now: number,
): Pen {
	if (!writerUid) return 'free';
	if (writerUid === uid) return 'mine';
	const { draftAt = 0, draftBy } = proposal ?? {};
	const idle = draftBy !== writerUid || Math.abs(now - draftAt) >= NEEDS_PEN_IDLE_MS;

	return idle ? 'left' : 'held';
}

export const wordsOf = (body: ProposalBody | undefined): string =>
	body ? textToModerate(body) : '';

/** What the group wrote last, sent or not. */
export const savedText = (proposal: ClassGroupProposal | null | undefined): string =>
	wordsOf(proposal?.draft ?? proposal?.sent?.body);

export const sentText = (proposal: ClassGroupProposal | null | undefined): string =>
	wordsOf(proposal?.sent?.body);

export const maxWordsOf = ({ plan }: Pick<ClassNeedsGame, 'plan'>): number =>
	plan.rules.proposalMaxWords ?? NEEDS_PROPOSAL_MAX_WORDS;

/** The same proposal, whatever the spaces and the final dot. */
export const isSameText = (text: string, body: ProposalBody | undefined): boolean =>
	body !== undefined && comparableBody(textBody(text)) === comparableBody(body);

type NeedsOfGame = Pick<ClassNeedsGame, 'needs' | 'needsVersion'>;

const answers = (coverage: Coverage, { needId }: ClassNeed): boolean => (coverage[needId] ?? 0) > 0;

export interface CheckView {
	/** The text changed since it was checked. */
	isStale: boolean;
	answered: ClassNeed[];
	/** The share of the class's need points it answers, 0..1: the number of the big screen. */
	share: number;
}

/** What the last check said, or null when these needs were never checked. */
export function checkView(
	check: ClassGroupProposal['check'],
	text: string,
	{ needs, needsVersion }: NeedsOfGame,
): CheckView | null {
	if (check?.needsVersion !== needsVersion) return null;

	return {
		isStale: !isSameText(text, check.body),
		answered: needs.filter((need) => answers(check.coverage, need)),
		share: coverScore(weightsOf(needs), check.coverage),
	};
}

/** Sent, and not hidden by the teacher. */
export const isInPlay = ({ sent, hiddenAt }: ClassGroupProposal): boolean =>
	sent !== undefined && hiddenAt === undefined;

export interface ClassCoverage {
	/** The share of the need points that the best proposal answers, 0..1; null before any check. */
	best: number | null;
	/** needId -> how many proposals answer it. */
	answeredBy: Record<string, number>;
}

/** What the proposals that were sent answer, for the whole class. */
export function classCoverage(
	proposals: readonly ClassGroupProposal[],
	{ needs, needsVersion }: NeedsOfGame,
): ClassCoverage {
	const weights = weightsOf(needs);
	const checked = proposals
		.filter(isInPlay)
		.filter(({ sent, check }) => check?.hash === sent?.hash)
		.flatMap(({ check }) => (check?.needsVersion === needsVersion ? [check.coverage] : []));

	return {
		best:
			checked.length > 0
				? Math.max(...checked.map((coverage) => coverScore(weights, coverage)))
				: null,
		answeredBy: Object.fromEntries(
			needs.map((need) => [
				need.needId,
				checked.filter((coverage) => answers(coverage, need)).length,
			]),
		),
	};
}

/**
 * The needs the text a group sent answers, by the check of that text for these needs; null when
 * it was never checked, which is not the same as answering none.
 */
export function answeredIds(
	proposal: ClassGroupProposal | null | undefined,
	{ needs, needsVersion }: NeedsOfGame,
): string[] | null {
	const { sent, check } = proposal ?? {};
	if (!sent || check?.hash !== sent.hash || check.needsVersion !== needsVersion) return null;

	return needs.filter((need) => answers(check.coverage, need)).map(({ needId }) => needId);
}

export const percent = (share: number): number => Math.round(share * 100);
