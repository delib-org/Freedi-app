import { isGameStepType } from '@freedi/shared-types';
import type { GamePlanStep, GameStepType } from '@freedi/shared-types';
import { countPoints } from '../pick/needChoices';
import { needsInput } from './needsInput';
import { freezesNeeds, needsClassNeeds, needsPick } from './needsPick';
import { seating } from './seating';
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
	needsInput,
	needsPick,
	groupProposal: { refusal: needsClassNeeds, opens: freezesNeeds },
	/** The points once more, here and at the results: a latecomer picked after the class did. */
	compare: { refusal: needsClassNeeds, opens: freezesNeeds, work: countPoints },
	results: { refusal: needsClassNeeds, opens: freezesNeeds, work: countPoints },
};

export type HandlerOf = (step: Pick<GamePlanStep, 'type'>) => StepHandler;

export const handlerOf: HandlerOf = ({ type }) => {
	if (!isGameStepType(type)) throw new RangeError(`Unknown game step type: ${type}`);

	return STEP_HANDLERS[type];
};
