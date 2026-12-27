import m from 'mithril';
import { WORK_STATUS, opensGroups, seatsLatecomers } from '@freedi/shared-types';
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
/**
 * Where students open the groups: the group this phone was in ('' = none, or alone in it) while
 * the class divided. The server places the rest as the step ends, and they are told where.
 */
let openedSeat: string | null = null;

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
	openedSeat = null;
}

/** True once the server placed this student as the dividing step ended. */
function wasPlaced(game: ClassNeedsGame): boolean {
	if (!opensGroups(game.plan)) {
		openedSeat = null;

		return false;
	}
	const dividing = game.plan.steps.findIndex(({ type }) => type === 'seating');
	const seat = classState.mySubscription?.tableId ?? '';
	const group = game.groups.find(({ tableId }) => tableId === seat);
	if (game.stepIndex <= dividing) {
		// A group of one is dissolved as the step ends: that student has no group yet.
		openedSeat = group?.size === 1 ? '' : seat;

		return false;
	}
	const isClosing =
		game.work?.status === WORK_STATUS.running && game.work.closesSteps?.includes(dividing);
	// Until the new seat arrives the old one names no group.
	if (openedSeat === null || isClosing || !group) return false;
	const isNew = openedSeat === '' ? group.size > 1 : seat !== openedSeat;
	openedSeat = null;

	return isNew;
}

function showSeated(): void {
	phase = 'seated';
	wakeIn(SEATED_CARD_MS, endLate);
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
	const placed = wasPlaced(game);
	if ((phase === 'joining' && seated) || placed) showSeated();
	if (phase === 'joining' && !waits) phase = 'none';
	followWait(waits);

	return phase !== 'none';
}
