/**
 * Timing of the popups on information icons (see ui-polish: menus and popups
 * open on hover after ~0.12s, on keyboard focus and on long press).
 */
export const UI = {
	/** Hover delay before the popup opens. */
	POPUP_HOVER_DELAY_MS: 120,
	/** How long a touch must stay down to count as a long press. */
	POPUP_LONG_PRESS_MS: 450,
} as const;
