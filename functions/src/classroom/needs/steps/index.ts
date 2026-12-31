import { isGameStepType } from '@freedi/shared-types';
import type { GamePlanStep, GameStepType } from '@freedi/shared-types';
import { compare } from './compare';
import { groupProposal } from './groupProposal';
import { guiding } from './guiding';
import { needsInput } from './needsInput';
import { needsPick } from './needsPick';
import { rate } from './rate';
import { results } from './results';
import { seating } from './seating';
import type { StepHandler } from './stepHandler';

/**
 * One handler per step type. An empty one moves by the clock alone; a step with work of its own
 * has its own file here.
 */
export const STEP_HANDLERS: Record<GameStepType, StepHandler> = {
	waiting: {},
	opening: {},
	mixKeyInput: {},
	seating,
	guiding,
	needsInput,
	needsPick,
	groupProposal,
	compare,
	rate,
	results,
};

export type HandlerOf = (step: Pick<GamePlanStep, 'type'>) => StepHandler;

export const handlerOf: HandlerOf = ({ type }) => {
	if (!isGameStepType(type)) throw new RangeError(`Unknown game step type: ${type}`);

	return STEP_HANDLERS[type];
};
