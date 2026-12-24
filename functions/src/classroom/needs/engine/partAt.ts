import type { ClassNeedsGame, GamePlanPart, GamePlanStep } from '@freedi/shared-types';

/** The step and the part a game stands at. */
export function partAt(game: Pick<ClassNeedsGame, 'plan' | 'stepIndex' | 'partIndex'>): {
	step: GamePlanStep;
	part: GamePlanPart;
} {
	const step = game.plan.steps[game.stepIndex];

	return { step, part: step.parts[game.partIndex] };
}
