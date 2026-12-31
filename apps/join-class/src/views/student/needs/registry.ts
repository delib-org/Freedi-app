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

/** `late`: a student who came after the class was divided, whatever step the class is at. */
export type ScreenKey = GameStepType | 'late';

export const isScreenKey = (key: string): key is ScreenKey => key === 'late' || isGameStepType(key);

const LAZY: Partial<Record<ScreenKey, () => Promise<Screen>>> = {
	mixKeyInput: () => import('./steps/MixKey').then((mod) => mod.MixKey),
	seating: () => import('./steps/Group').then((mod) => mod.Group),
	guiding: () => import('./steps/Guiding').then((mod) => mod.Guiding),
	needsInput: () => import('./steps/MyNeed').then((mod) => mod.MyNeed),
	needsPick: () => import('./steps/NeedsPick').then((mod) => mod.NeedsPick),
	groupProposal: () => import('./steps/OurProposal').then((mod) => mod.OurProposal),
	compare: () => import('./steps/Compare').then((mod) => mod.Compare),
	rate: () => import('./steps/Rate').then((mod) => mod.Rate),
	results: () => import('./steps/Results').then((mod) => mod.Results),
	late: () => import('./steps/LatePath').then((mod) => mod.LatePath),
};

const loaded: Partial<Record<ScreenKey, Screen>> = { waiting: Waiting, opening: Opening };

export const LAZY_SCREENS = Object.keys(LAZY) as ScreenKey[];

export async function loadScreen(type: ScreenKey): Promise<void> {
	const load = LAZY[type];
	if (load && !loaded[type]) loaded[type] = await load();
}

export const isScreenLoaded = (type: ScreenKey): boolean => Boolean(loaded[type]);

/** The screen of a step, `TitledStep` for a step that has none, or null while its code is on the way. */
export function screenOf(type: string): Screen | null {
	if (!isScreenKey(type)) return TitledStep;

	return loaded[type] ?? (LAZY[type] ? null : TitledStep);
}
