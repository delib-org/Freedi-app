import m from 'mithril';
import { expectGameRead } from '@/lib/entryTrace';
import type { NeedsStageAttrs } from './needs/NeedsStage';

/**
 * The door to the needs game (views/student/needs), in the entry bundle: it brings the game's
 * chunk, its words and its live doc together, and nothing of them for a classic game.
 */

const RETRY_MS = 2_000;

let stage: m.ComponentTypes<NeedsStageAttrs> | null = null;

/** The game's screen, or null while its code and words are on the way. */
export function needsStage(): m.ComponentTypes<NeedsStageAttrs> | null {
	return stage;
}

/** Follows the game of this lesson; returns the stop. */
export function openNeedsStage(mainId: string): () => void {
	let closed = false;
	let stopGame: (() => void) | undefined;
	expectGameRead();

	const open = async (): Promise<void> => {
		if (closed) return;
		try {
			const { NeedsStage, openNeedsGame } = await import('./needs/NeedsStage');
			if (closed) return;
			stopGame = openNeedsGame(mainId, () => {
				stage = NeedsStage;
				m.redraw();
			});
		} catch {
			// A weak school network: ask until it comes. The entry trace reports a phone that waited long.
			setTimeout(open, RETRY_MS);
		}
	};
	void open();

	return () => {
		closed = true;
		stopGame?.();
	};
}
