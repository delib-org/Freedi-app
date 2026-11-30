/**
 * The geometry of the "proposals vs the goal" board (Trello XTaTOChc).
 *
 * A proposal's consensus lives on a -1 .. +1 scale (-1: everybody disagrees, 0: split, +1: everybody
 * agrees). The gate is stored as `votingSettings.threshold` on that SAME scale (0 .. 1, shown to the
 * teacher as a percent), and a proposal passes when `consensus >= gate` (see `gateRows`). So the gate
 * line is drawn at the gate's own value, never converted.
 *
 * Every position here is a fraction 0..1 along the track measured from its INLINE start: the CSS places
 * bars and labels with logical properties, so in a right-to-left page the whole scale mirrors, and the
 * labels, the bars and the gate line always agree with each other.
 */

/** The gate slider: the gate is a 0 .. 1 threshold on the consensus scale, moved in 5% steps. */
export const GATE_MIN = 0;
export const GATE_MAX = 1;
export const GATE_STEP = 0.05;

export const SCALE_MIN = -1;
export const SCALE_MAX = 1;
const SCALE_SPAN = SCALE_MAX - SCALE_MIN;
/** The 0 point sits in the middle of the track. */
export const SCALE_ZERO_POSITION = 0.5;
/** A label closer than this to either end is aligned inwards so it is not cut off. */
const EDGE_ZONE = 0.1;
const SCORE_DECIMALS = 2;
const MINUS_SIGN = '−';

export type BarSide = 'agree' | 'disagree' | 'none';
export type LabelAlign = 'start' | 'center' | 'end';

export interface BarGeometry {
	/** Which colour the bar takes; `none` is exactly 0 (no bar at all). */
	side: BarSide;
	/** Where the bar starts along the track, 0..1 from the inline start. */
	from: number;
	/** How long the bar is, as a fraction of the whole track. */
	span: number;
}

function clampToScale(value: number): number {
	if (!Number.isFinite(value)) return 0;

	return Math.min(SCALE_MAX, Math.max(SCALE_MIN, value));
}

/** Where a value sits along the track: -1 -> 0, 0 -> 0.5, +1 -> 1. */
export function scalePosition(value: number): number {
	return (clampToScale(value) - SCALE_MIN) / SCALE_SPAN;
}

/** Negative bars grow from 0 toward -1 (the "disagree" end), positive ones toward +1. */
export function barGeometry(consensus: number): BarGeometry {
	const position = scalePosition(consensus);
	const span = Math.abs(position - SCALE_ZERO_POSITION);
	if (span === 0) return { side: 'none', from: SCALE_ZERO_POSITION, span: 0 };
	if (position < SCALE_ZERO_POSITION) return { side: 'disagree', from: position, span };

	return { side: 'agree', from: SCALE_ZERO_POSITION, span };
}

/** Where a label anchored at `position` should hang so it never spills out of the axis. */
export function labelAlign(position: number): LabelAlign {
	if (position <= EDGE_ZONE) return 'start';
	if (position >= 1 - EDGE_ZONE) return 'end';

	return 'center';
}

/** The score with its sign, so the number says the side too: "+0.52", "-0.34", "0.00". */
export function signedScore(consensus: number): string {
	const rounded = Number(clampToScale(consensus).toFixed(SCORE_DECIMALS));
	if (rounded === 0) return (0).toFixed(SCORE_DECIMALS);
	const digits = Math.abs(rounded).toFixed(SCORE_DECIMALS);

	return rounded > 0 ? `+${digits}` : `${MINUS_SIGN}${digits}`;
}

/** The gate as the line label reads it: a decimal on the -1..+1 scale ("0.6"). */
export function gateLabel(gate: number): string {
	return String(Number(clampToScale(gate).toFixed(SCORE_DECIMALS)));
}
