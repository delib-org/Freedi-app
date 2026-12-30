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
	const open = order.filter(({ place }) => place >= podium.from);
	const last = open[open.length - 1];
	const rolling = last?.place === podium.from && isRolling(podium.at, now) ? last : null;
	const risen = open.filter((step) => step !== rolling);
	const done = risen.length === order.length;

	return {
		steps,
		rolling,
		current: rolling || done ? null : (risen[risen.length - 1] ?? null),
		next: order[open.length] ?? null,
		done,
		stateOf: (place) => {
			if (rolling?.place === place) return 'rolling';

			return risen.some((step) => step.place === place) ? 'risen' : 'waiting';
		},
	};
}
