import type m from 'mithril';
import { isGameStepType } from '@freedi/shared-types';
import type { GameStepType } from '@freedi/shared-types';
import type { NeedsStepAttrs } from './stepScreen';
import { Opening } from './steps/Opening';
import { TitledStep } from './steps/TitledStep';
import { Waiting } from './steps/Waiting';

/**
 * One screen per step type (architecture 1.3). The first two are part of the shell; every
 * other screen is a chunk of its own, warmed in this order while the student waits.
 */

type Screen = m.ComponentTypes<NeedsStepAttrs>;

const LAZY: Partial<Record<GameStepType, () => Promise<Screen>>> = {
	mixKeyInput: () => import('./steps/MixKey').then((mod) => mod.MixKey),
};

const loaded: Partial<Record<GameStepType, Screen>> = { waiting: Waiting, opening: Opening };

export const LAZY_STEP_TYPES = Object.keys(LAZY) as GameStepType[];

export async function loadStepScreen(type: GameStepType): Promise<void> {
	const load = LAZY[type];
	if (load && !loaded[type]) loaded[type] = await load();
}

export const isStepLoaded = (type: GameStepType): boolean => Boolean(loaded[type]);

/** The screen of a step, `TitledStep` for a step that has none, or null while its code is on the way. */
export function screenOf(type: string): Screen | null {
	if (!isGameStepType(type)) return TitledStep;

	return loaded[type] ?? (LAZY[type] ? null : TitledStep);
}
