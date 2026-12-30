import type { ClassNeedsGame } from '@freedi/shared-types';
import { consensusOf, consensusView, podiumOf } from './consensusView';
import type { PodiumStep } from './consensusView';

/**
 * Pure: how much of the podium is open. The teacher opens it place by place, from the last to the
 * first; every press starts with a drum roll, on every screen at the same time.
 */

export const ROLL_MS = 2_400;

export type StepState = 'waiting' | 'rolling' | 'risen';

export interface PodiumReveal {
	steps: PodiumStep[];
	/** The place the drums roll for. */
	rolling: PodiumStep | null;
	/** The place the last press opened: its group talks now. Null before the first and at the end. */
	current: PodiumStep | null;
	/** The place the next press opens. */
	next: PodiumStep | null;
	/** Every place is open, or this game has no places to open. */
	done: boolean;
	stateOf: (place: number) => StepState;
}

type Game = Pick<ClassNeedsGame, 'groups' | 'results' | 'podium'>;

function stepsOf({ groups, results }: Game, textOf?: (tableId: string) => string): PodiumStep[] {
	const consensus = consensusOf(results);

	return results && consensus
		? podiumOf(consensusView({ groups, results }, consensus, textOf))
		: [];
}

/** A screen whose clock is far off does not roll at all, rather than for minutes. */
const isRolling = (at: number, now: number): boolean => Math.abs(now - at) < ROLL_MS;

export function revealOf(
	game: Game,
	now: number,
	textOf?: (tableId: string) => string,
): PodiumReveal {
	const steps = stepsOf(game, textOf);
	const { podium } = game;
	if (!podium || steps.length === 0) {
		return { steps, rolling: null, current: null, next: null, done: true, stateOf: () => 'risen' };
	}
	const order = [...steps].reverse();
	const opened = Math.min(podium.shown, order.length);
	const rolls = opened > 0 && isRolling(podium.at, now);
	const risen = order.slice(0, rolls ? opened - 1 : opened);
	const rolling = rolls ? order[opened - 1] : null;
	const done = risen.length === order.length;

	return {
		steps,
		rolling,
		current: rolls || done ? null : (risen[risen.length - 1] ?? null),
		next: order[opened] ?? null,
		done,
		stateOf: (place) => {
			if (rolling?.place === place) return 'rolling';

			return risen.some((step) => step.place === place) ? 'risen' : 'waiting';
		},
	};
}
