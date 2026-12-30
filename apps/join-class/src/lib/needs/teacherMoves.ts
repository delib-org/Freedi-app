import {
	CLOCK_STATE,
	NEEDS_GAME_STATUS,
	NEEDS_PART,
	NEEDS_REFUSAL,
	NEEDS_STEP_KEY,
	PART_UNTIL,
	guidingRoundOf,
	usesRating,
} from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { hasFailedWork, isBeforeStart, isLastStep, partAt, stepAt } from './gameState';
import { isTeacherReading } from './teacherCheck';

/** Pure: what the teacher's bar offers at each moment of the game. */

/** The one big button. `next` opens the next step, `openPart` the next part of the same step. */
export type PrimaryMove = 'start' | 'next' | 'openPart' | 'end';

export interface Primary {
	move: PrimaryMove;
	labelKey: string;
	/** The server is still making what the move needs, so there is nothing to press yet. */
	waits?: boolean;
}

/** Each round of questions: the groups choose, talk, and choose again until the last round. */
function guidingPrimary(game: ClassNeedsGame): Primary | null {
	const now = guidingRoundOf(game);
	if (!now) return null;
	if (now.choosing) return { move: 'openPart', labelKey: 'needs.bar.open_talk' };

	return now.round + 1 < now.max
		? { move: 'openPart', labelKey: 'needs.bar.next_question' }
		: { move: 'next', labelKey: 'needs.bar.next' };
}

/** Inside the rating: on to improving, on to the check, on to rating again, and only then the next step. */
function ratingPrimary(game: ClassNeedsGame): Primary | null {
	if (stepAt(game)?.key !== NEEDS_STEP_KEY.rate) return null;
	const part = partAt(game)?.key;
	if (part === NEEDS_PART.rate) return { move: 'openPart', labelKey: 'needs.bar.open_improve' };
	if (part === NEEDS_PART.improve) {
		return { move: 'openPart', labelKey: 'needs.bar.end_improve' };
	}
	// In a game with her check the press approves what passed (`pressPrimary`).
	if (part === NEEDS_PART.teacherRead || isTeacherReading(game)) {
		return { move: 'openPart', labelKey: 'needs.bar.approve_and_rate' };
	}
	if (part === NEEDS_PART.gather && !hasFailedWork(game)) {
		return { move: 'openPart', labelKey: 'needs.bar.approve_and_rate', waits: true };
	}
	// While the proposals are handed out there is nothing to press; a class with too few goes on.
	const waits = part === NEEDS_PART.dealing && !hasFailedWork(game);

	return waits ? { move: 'openPart', labelKey: 'needs.bar.open_improve', waits } : null;
}

export function primaryOf(game: ClassNeedsGame): Primary {
	if (isBeforeStart(game)) return { move: 'start', labelKey: 'needs.bar.start' };
	if (isLastStep(game)) return { move: 'end', labelKey: 'needs.bar.finish' };
	const inStep = guidingPrimary(game) ?? ratingPrimary(game);
	if (inStep) return inStep;
	const step = stepAt(game)?.key;
	const part = partAt(game);
	if (part?.key === NEEDS_PART.explain)
		return { move: 'openPart', labelKey: 'needs.bar.open_talk' };
	// The class writes next: opening the next step from a round would skip what they came to do.
	if (part?.key === NEEDS_PART.round) return { move: 'openPart', labelKey: 'needs.bar.open_write' };
	if (step === NEEDS_STEP_KEY.needs) return { move: 'next', labelKey: 'needs.bar.mix' };
	if (step === NEEDS_STEP_KEY.needsPick && part?.key === NEEDS_PART.mixing) {
		return { move: 'openPart', labelKey: 'needs.bar.open_pick', waits: true };
	}
	if (step === NEEDS_STEP_KEY.needsPick && part?.until === PART_UNTIL.teacher) {
		return { move: 'openPart', labelKey: 'needs.bar.open_pick' };
	}

	return { move: 'next', labelKey: 'needs.bar.next' };
}

/**
 * Too few proposals to rate (or, in an older game, to compare): the Results step instead, without
 * a winner. The index of that step, or null when the refusal is another or that step is not next.
 */
const NEEDS_PROPOSALS: readonly string[] = ['rate', 'compare'];

export function skipToResultsOf(game: ClassNeedsGame, refusal: string | null): number | null {
	if (refusal !== NEEDS_REFUSAL.tooFewProposals) return null;
	const steps = game.plan.steps;
	// Also when she let too few through, at the check itself.
	const isNext = NEEDS_PROPOSALS.includes(steps[game.stepIndex + 1]?.type ?? '');
	if (!isNext && !isTeacherReading(game)) return null;
	const results = steps.findIndex(
		(step, index) => index > game.stepIndex && step.type === 'results',
	);

	return results === -1 ? null : results;
}

export type ClockButton = 'stop' | 'run';

/** The stop / run button, or null when no time runs (the wait, the server at work). */
export function clockButtonOf(game: ClassNeedsGame): ClockButton | null {
	if (game.status !== NEEDS_GAME_STATUS.live) return null;
	if (game.clock.state === CLOCK_STATE.running) return 'stop';

	return game.clock.state === CLOCK_STATE.stopped ? 'run' : null;
}

/** A back move says what is kept before it is made; a step whose work is kept as it is says only that. */
const BACK_KEY: Record<string, string> = {
	[NEEDS_STEP_KEY.side]: 'needs.peek.back.side',
	[NEEDS_STEP_KEY.tables]: 'needs.peek.back.tables',
	[NEEDS_STEP_KEY.guiding]: 'needs.peek.back.guiding',
	[NEEDS_STEP_KEY.needs]: 'needs.peek.back.needs',
	[NEEDS_STEP_KEY.needsPick]: 'needs.peek.back.needsPick',
	[NEEDS_STEP_KEY.groupProposal]: 'needs.peek.back.groupProposal',
	[NEEDS_STEP_KEY.compare]: 'needs.peek.back.compare',
	[NEEDS_STEP_KEY.rate]: 'needs.peek.back.rate',
};

/** What a game that rates says in place of the words of a game that compares. */
const RATED_KEY: Record<string, string> = {
	'needs.peek.back.groupProposal': 'needs.peek.back.groupProposal_rated',
	'needs.peek.groupProposal.body': 'needs.peek.groupProposal.rated',
	'needs.peek.results.body': 'needs.peek.results.rated',
	'needs.refusal.too_few_proposals': 'needs.refusal.too_few_to_rate',
	'needs.refusal.no_comparison': 'needs.refusal.no_rating',
};

type Planned = Pick<ClassNeedsGame, 'plan'>;

const wordsFor = (key: string, game?: Planned): string =>
	game && usesRating(game.plan) ? (RATED_KEY[key] ?? key) : key;

export function backNoteKey(stepKey: string, studentsOpen = false, game?: Planned): string {
	if (studentsOpen && stepKey === NEEDS_STEP_KEY.tables) return 'needs.peek.back.tables_students';

	return wordsFor(BACK_KEY[stepKey] ?? 'needs.peek.back.other', game);
}

const BODY_KEY: Record<string, string> = {
	[NEEDS_STEP_KEY.waiting]: 'needs.peek.waiting.body',
	[NEEDS_STEP_KEY.opening]: 'needs.peek.opening.body',
	[NEEDS_STEP_KEY.side]: 'needs.peek.side.body',
	[NEEDS_STEP_KEY.tables]: 'needs.peek.tables.body',
	[NEEDS_STEP_KEY.guiding]: 'needs.peek.guiding.body',
	[NEEDS_STEP_KEY.needs]: 'needs.peek.needs.body',
	[NEEDS_STEP_KEY.needsPick]: 'needs.peek.needsPick.body',
	[NEEDS_STEP_KEY.groupProposal]: 'needs.peek.groupProposal.body',
	[NEEDS_STEP_KEY.compare]: 'needs.peek.compare.body',
	[NEEDS_STEP_KEY.rate]: 'needs.peek.rate.body',
	[NEEDS_STEP_KEY.results]: 'needs.peek.results.body',
};

/** Where students open the groups, the computer mixes nobody: two cards say something else. */
const STUDENTS_BODY_KEY: Record<string, string> = {
	[NEEDS_STEP_KEY.side]: 'needs.peek.side.body_students',
	[NEEDS_STEP_KEY.tables]: 'needs.peek.tables.body_students',
};

export function bodyKey(stepKey: string, studentsOpen = false, game?: Planned): string | null {
	const key = (studentsOpen ? STUDENTS_BODY_KEY[stepKey] : undefined) ?? BODY_KEY[stepKey];

	return key ? wordsFor(key, game) : null;
}

const REFUSAL_KEY: Record<string, string> = {
	[NEEDS_REFUSAL.noGroups]: 'needs.refusal.no_groups',
	[NEEDS_REFUSAL.noClassNeeds]: 'needs.refusal.no_class_needs',
	[NEEDS_REFUSAL.tooFewProposals]: 'needs.refusal.too_few_proposals',
	[NEEDS_REFUSAL.noComparison]: 'needs.refusal.no_comparison',
	[NEEDS_REFUSAL.notLive]: 'needs.refusal.not_live',
	[NEEDS_REFUSAL.groupsWrite]: 'needs.refusal.groups_write',
	[NEEDS_REFUSAL.language]: 'needs.refusal.language',
	[NEEDS_REFUSAL.tooLong]: 'needs.refusal.too_long',
	[NEEDS_REFUSAL.needsFull]: 'needs.refusal.needs_full',
	[NEEDS_REFUSAL.tooLate]: 'needs.refusal.too_late',
	[NEEDS_REFUSAL.textChanged]: 'needs.ours.stale',
};

/** i18n key of the words for a refused move; an unknown reason gets the general line. */
export function refusalKey(reason: string, game?: Planned): string {
	return wordsFor(REFUSAL_KEY[reason] ?? 'needs.refusal.other', game);
}
