import { array, InferOutput, number, object, optional, string } from 'valibot';
import type { Statement } from '../statement/StatementTypes';
import { ResearchScoreSchema } from './researchModeModel';

/**
 * Replacing a paragraph's text in Research Mode. A wording keeps its id for
 * life: the original text is the paragraph itself, every other one is its
 * option. Replacing only changes which of them is current.
 */

/** A text that was current. Kept on the paragraph, oldest first; server-only. */
export const ResearchEarlierWordingSchema = object({
	wordingId: string(),
	text: string(),
	replacedBy: string(),
	replacedAt: number(),
	/** Absent when the text was changed outside Research Mode. */
	confirmedBy: optional(string()),
	/** Its entry in the version history. */
	version: number(),
	/** How sure it was that the new wording holds up better. */
	probability: optional(number()),
	score: optional(ResearchScoreSchema),
	newScore: optional(ResearchScoreSchema),
});

export type ResearchEarlierWording = InferOutput<typeof ResearchEarlierWordingSchema>;

export const ResearchEarlierWordingsSchema = array(ResearchEarlierWordingSchema);

/** Why a wording cannot replace the current one yet. */
export type ReplacementBlock =
	| 'noProposal'
	| 'noLeader'
	| 'currentLeads'
	| 'notTested'
	| 'notClear'
	| 'premise'
	| 'waitingProposed'
	| 'waitingCurrent'
	| 'scoring'
	| 'frozen';

/** These stop the clock; any other block starts it again from zero. */
const PAUSES: readonly ReplacementBlock[] = [
	'waitingProposed',
	'waitingCurrent',
	'scoring',
	'frozen',
];

/** Where one paragraph stands; the document id is the paragraph's. Server-only. */
export interface ResearchReplacementState {
	paragraphId: string;
	documentId: string;
	currentId: string;
	/** The paragraph's text; its tests are of these words only. */
	currentText: string;
	candidateId: string | null;
	probability: number | null;
	blocks: ReplacementBlock[];
	/** Time the conditions held before the last pause. */
	accruedMs: number;
	/** Since when they hold now; null while paused or blocked. */
	runningSince: number | null;
	/** Creation time of the newest proposal; a newer one restarts the clock. */
	newestProposalAt: number;
	/** The advanced values in force; other values restart the clock. */
	conditions: string;
	/** When the data behind this was read. */
	updatedAt: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function currentWordingIdOf(paragraph: Statement): string {
	return paragraph.researchCurrentWordingId ?? paragraph.statementId;
}

export function isEarlierWording(paragraph: Statement, wordingId: string): boolean {
	return (paragraph.researchEarlierWordings ?? []).some((earlier) => earlier.wordingId === wordingId);
}

/** Became the text by the older tools: not a proposal any more. */
export function isUsedOutsideMode(paragraph: Statement, option: Statement): boolean {
	return (
		option.versionControl?.promotedToVersion !== undefined &&
		currentWordingIdOf(paragraph) !== option.statementId &&
		!isEarlierWording(paragraph, option.statementId)
	);
}

/** The lead itself is fine; only time or a pause stands between. */
export function isCloseToReplacing({ candidateId, blocks }: ResearchReplacementState): boolean {
	return candidateId !== null && blocks.every((block) => PAUSES.includes(block));
}

export function stableMs(state: ResearchReplacementState, now: number): number {
	const running = state.runningSince === null ? 0 : Math.max(0, now - state.runningSince);

	return state.accruedMs + running;
}

export function isEligibleToReplace(
	state: ResearchReplacementState,
	waitingPeriodDays: number,
	now: number,
): boolean {
	return (
		state.candidateId !== null &&
		state.blocks.length === 0 &&
		stableMs(state, now) >= waitingPeriodDays * DAY_MS
	);
}

export function stableDays(state: ResearchReplacementState, now: number): number {
	return Math.floor(stableMs(state, now) / DAY_MS);
}

/** The clock after a new look at the data. */
export function nextReplacementState(
	previous: ResearchReplacementState | undefined,
	found: Omit<ResearchReplacementState, 'accruedMs' | 'runningSince'>,
): ResearchReplacementState {
	const now = found.updatedAt;
	const holds = found.candidateId !== null && found.blocks.length === 0;
	const isSame =
		previous !== undefined &&
		previous.candidateId === found.candidateId &&
		previous.currentId === found.currentId &&
		previous.currentText === found.currentText &&
		previous.conditions === found.conditions &&
		found.newestProposalAt <= previous.newestProposalAt;
	const isPaused = !holds && isCloseToReplacing({ ...found, accruedMs: 0, runningSince: null });
	const accruedMs = isSame && (holds || isPaused) ? stableMs(previous, now) : 0;

	return { ...found, accruedMs, runningSince: holds ? now : null };
}
