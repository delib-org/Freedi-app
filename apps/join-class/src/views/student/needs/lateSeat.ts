import m from 'mithril';
import { seatsLatecomers } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';

/**
 * Whether this phone belongs to a latecomer: the class is divided and this student has no
 * group. Then their own path replaces the class's step until they sit, and shows for a while
 * where they sit.
 */

/** A class that was just divided: the seat reaches each phone a moment after the groups do. */
export const SEAT_GRACE_MS = 2_000;
export const SEATED_CARD_MS = 20_000;

type Phase = 'none' | 'joining' | 'seated';

let phase: Phase = 'none';
let waitingSince: number | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function wakeIn(ms: number, act: () => void = () => undefined): void {
	clearTimeout(timer);
	timer = setTimeout(() => {
		act();
		m.redraw();
	}, ms);
}

/** The latecomer read where they sit, or left the game: on with the class. */
export function endLate(): void {
	clearTimeout(timer);
	phase = 'none';
	waitingSince = null;
}

function followWait(waits: boolean): void {
	if (!waits) {
		waitingSince = null;

		return;
	}
	if (waitingSince === null) {
		waitingSince = Date.now();
		wakeIn(SEAT_GRACE_MS);
	}
	if (Date.now() - waitingSince >= SEAT_GRACE_MS) phase = 'joining';
}

export function isLateNow(game: ClassNeedsGame): boolean {
	const seated = Boolean(classState.mySubscription?.tableId);
	const waits = Boolean(classState.mySubscription) && !seated && seatsLatecomers(game);
	if (phase === 'joining' && seated) {
		phase = 'seated';
		wakeIn(SEATED_CARD_MS, endLate);
	}
	if (phase === 'joining' && !waits) phase = 'none';
	followWait(waits);

	return phase !== 'none';
}
