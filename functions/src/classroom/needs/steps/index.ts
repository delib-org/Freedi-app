import { isGameStepType } from '@freedi/shared-types';
import type { GamePlanStep, GameStepType } from '@freedi/shared-types';
import { needsGroups, seating } from './seating';
import type { StepHandler } from './stepHandler';

/**
 * One handler per step type. An empty one moves by the clock alone; each step gets its
 * own file here together with the work it needs (build plan, phases 5 to 8).
 */
export const STEP_HANDLERS: Record<GameStepType, StepHandler> = {
	waiting: {},
	opening: {},
	mixKeyInput: {},
	seating,
	needsInput: { refusal: needsGroups },
	needsPick: { refusal: needsGroups },
	groupProposal: { refusal: needsGroups },
	compare: { refusal: needsGroups },
	results: { refusal: needsGroups },
};

export type HandlerOf = (step: Pick<GamePlanStep, 'type'>) => StepHandler;

export const handlerOf: HandlerOf = ({ type }) => {
	if (!isGameStepType(type)) throw new RangeError(`Unknown game step type: ${type}`);

	return STEP_HANDLERS[type];
};
