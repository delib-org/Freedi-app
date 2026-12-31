import m from 'mithril';
import { NEEDS_STEP_KEY } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { stepAt } from './gameState';

/**
 * Is the information open over the work (IA needs-after-doron, E)? Kept outside the screens, so a
 * step that moves to its next part leaves it open; another step closes it. The phone's Back closes
 * it too: a student who presses Back to return to the work must not leave the game.
 */

const placeOf = (game: ClassNeedsGame): string => `${game.mainId}|${stepAt(game)?.key ?? ''}`;

let openAt: string | null = null;

export const isInfoOpen = (game: ClassNeedsGame): boolean => openAt === placeOf(game);

function onBack(): void {
	window.removeEventListener('popstate', onBack);
	openAt = null;
	m.redraw();
}

export function openInfo(game: ClassNeedsGame): void {
	// Still set when the class moved on under an open layer: its place in the history is there already.
	const isInHistory = openAt !== null;
	openAt = placeOf(game);
	if (isInHistory) return;
	window.history.pushState(window.history.state, '');
	window.addEventListener('popstate', onBack);
}

/** Takes the layer's own place out of the history; `onBack` does the closing. */
export function closeInfo(): void {
	if (openAt !== null) window.history.back();
}

/** From the opening on: while a student waits for the start there is nothing to go back to. */
export const hasInfo = (game: ClassNeedsGame): boolean =>
	stepAt(game)?.key !== NEEDS_STEP_KEY.waiting;
