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

const wordsOf = (body: ProposalBody | undefined): string => (body ? textToModerate(body) : '');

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
	missing: ClassNeed[];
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
		missing: needs.filter((need) => !answers(check.coverage, need)),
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
	// A class that skipped the pick has no points: every need weighs the same, as in the results.
	const nobodyPicked = !needs.some(({ points: n = 0 }) => n > 0);
	const points = Object.fromEntries(
		needs.map(({ needId, points: n = 0 }) => [needId, nobodyPicked ? 1 : n]),
	);
	const total = Object.values(points).reduce((sum, n) => sum + n, 0);
	const checked = proposals
		.filter(isInPlay)
		.filter(({ sent, check }) => check?.hash === sent?.hash)
		.flatMap(({ check }) => (check?.needsVersion === needsVersion ? [check.coverage] : []));

	return {
		best:
			checked.length > 0
				? Math.max(
						...checked.map((coverage) => coverScore({ points, total, nobodyPicked }, coverage)),
					)
				: null,
		answeredBy: Object.fromEntries(
			needs.map((need) => [
				need.needId,
				checked.filter((coverage) => answers(coverage, need)).length,
			]),
		),
	};
}

export const percent = (share: number): number => Math.round(share * 100);
