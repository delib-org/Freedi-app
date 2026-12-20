import { firstClearTop } from '@/lib/a11yPlacement';
import { isSpotTaken } from '@/lib/clearSpot';
import { DOCK_HEIGHT_VAR } from '@/views/teacher/dockHeight';

/**
 * Where the feedback tab rests, and when it steps aside (docs/ia/join-class-feedback.md,
 * section 5): below the header, above the screen's main action, off anything pressable.
 */

const RESTING_SHARE = 0.55;
const STEP_PX = 24;
/** How far inside the tab's two ends to look: with its word it is far wider than one point. */
const END_INSET_PX = 6;
const TOP_MIN_PX = 80;
const BOTTOM_GAP_PX = 120;
const TEXT_FIELD =
	'textarea, select, [contenteditable="true"], input:not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="submit"])';
const OPEN_MODAL = 'dialog[open], [aria-modal="true"]';

/** Someone is writing, or something is open over the screen: the tab would be in the way. */
export function isScreenBusy(host: Element): boolean {
	const focused = document.activeElement;
	if (focused && !host.contains(focused) && focused.matches(TEXT_FIELD)) return true;

	return Array.from(document.querySelectorAll(OPEN_MODAL)).some((modal) => !host.contains(modal));
}

function dockHeight(): number {
	const raw = getComputedStyle(document.documentElement).getPropertyValue(DOCK_HEIGHT_VAR);

	return parseFloat(raw) || 0;
}

/** A height for the tab, or null when the whole edge is taken by things people press. */
export function clearTopFor(tab: HTMLElement): number | null {
	const max = window.innerHeight - BOTTOM_GAP_PX - dockHeight();
	const resting = Math.max(TOP_MIN_PX, Math.min(window.innerHeight * RESTING_SHARE, max));
	if (typeof document.elementsFromPoint !== 'function') return resting;
	const { left, right } = tab.getBoundingClientRect();
	const columns = [left + END_INSET_PX, (left + right) / 2, right - END_INSET_PX];
	const spotFor = (avoidText: boolean): number | null =>
		firstClearTop(resting, STEP_PX, TOP_MIN_PX, max, (top) =>
			columns.some((x) => isSpotTaken({ x, top, own: tab, avoidText })),
		);

	// Best is an empty margin; over plain text is acceptable, over a button never.
	return spotFor(true) ?? spotFor(false);
}
