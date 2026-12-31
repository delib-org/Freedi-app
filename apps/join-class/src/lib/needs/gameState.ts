import { CLOCK_STATE, NEEDS_STEP_KEY, WORK_STATUS } from '@freedi/shared-types';
import type { ClassNeedsGame, GamePlanPart, GamePlanStep } from '@freedi/shared-types';

/** Pure: what the game doc says about where the class is. No Firebase, no DOM. */

/** i18n key of a step's name. The teacher reads "students are joining" where a phone reads "waiting". */
const STEP_NAME_KEY: Record<string, string> = {
	[NEEDS_STEP_KEY.waiting]: 'step.waiting',
	[NEEDS_STEP_KEY.opening]: 'step.opening',
	[NEEDS_STEP_KEY.side]: 'step.side',
	[NEEDS_STEP_KEY.tables]: 'needs.step.tables',
	[NEEDS_STEP_KEY.guiding]: 'step.tableTalk',
	[NEEDS_STEP_KEY.needs]: 'step.needs',
	[NEEDS_STEP_KEY.needsPick]: 'step.needsPick',
	[NEEDS_STEP_KEY.groupProposal]: 'step.groupProposal',
	[NEEDS_STEP_KEY.compare]: 'step.compare',
	[NEEDS_STEP_KEY.rate]: 'step.rate',
	[NEEDS_STEP_KEY.results]: 'step.results',
};

export function stepNameKey(stepKey: string): string {
	return STEP_NAME_KEY[stepKey] ?? 'needs.kind_name';
}

type Placed = Pick<ClassNeedsGame, 'plan' | 'stepIndex' | 'partIndex'>;

export function stepAt(game: Placed): GamePlanStep | null {
	return game.plan.steps[game.stepIndex] ?? null;
}

export function partAt(game: Placed): GamePlanPart | null {
	return stepAt(game)?.parts[game.partIndex] ?? null;
}

/** "Step n of total", 1-based. */
export function progressOf(game: Pick<ClassNeedsGame, 'plan' | 'stepIndex'>): {
	n: number;
	total: number;
} {
	return { n: game.stepIndex + 1, total: game.plan.steps.length };
}

/** The question the class solves, for the top of every step; the opening is where it is first told. */
export function challengeOf(game: Pick<ClassNeedsGame, 'stepIndex' | 'question'>): string | null {
	return game.stepIndex > 0 ? game.question.trim() || null : null;
}

/** The wait before the game: nothing runs until the teacher's first press. */
export function isBeforeStart(game: Placed & Pick<ClassNeedsGame, 'clock'>): boolean {
	return game.stepIndex === 0 && game.clock.state === CLOCK_STATE.idle;
}

export function isLastStep(game: Pick<ClassNeedsGame, 'plan' | 'stepIndex'>): boolean {
	return game.stepIndex >= game.plan.steps.length - 1;
}

/** The server gave up on work it owes this step (the mix, the dealing, the results). */
export function hasFailedWork(game: Pick<ClassNeedsGame, 'work'>): boolean {
	return game.work?.status === WORK_STATUS.failed;
}

export function stepSeconds(step: GamePlanStep): number {
	return step.parts.reduce((sum, part) => sum + part.seconds, 0);
}
