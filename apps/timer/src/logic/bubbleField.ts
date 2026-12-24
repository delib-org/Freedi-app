/**
 * The soap bubbles of the last stretch, as plain numbers: where each bubble
 * is and how it moves. No drawing here, so the motion is testable in node.
 * Units are CSS pixels and seconds.
 */

export interface Bubble {
	x: number;
	y: number;
	radius: number;
	/** Upward speed, px/s. */
	rise: number;
	/** Side-to-side sway: amplitude (px), speed (rad/s) and phase. */
	sway: number;
	swaySpeed: number;
	phase: number;
	/** Which pre-drawn film the bubble wears, and its slow spin. */
	film: number;
	spin: number;
	angle: number;
	/** 0 → 1 as it appears, so nothing pops into view. */
	born: number;
}

export interface Field {
	width: number;
	height: number;
	bubbles: Bubble[];
}

export const FILM_COUNT = 4;
const MIN_RADIUS = 12;
const MAX_RADIUS = 70;
const AREA_PER_BUBBLE = 14000;
const MAX_BUBBLES = 34;
const MIN_BUBBLES = 10;
const FADE_IN_SECONDS = 1.2;

export type Random = () => number;

export function bubbleCount(width: number, height: number): number {
	return Math.max(
		MIN_BUBBLES,
		Math.min(MAX_BUBBLES, Math.round((width * height) / AREA_PER_BUBBLE)),
	);
}

/** Small bubbles are common, big ones rare, the way a real stream looks. */
function pickRadius(random: Random): number {
	return MIN_RADIUS + (MAX_RADIUS - MIN_RADIUS) * random() ** 2.2;
}

export function spawnBubble(
	width: number,
	height: number,
	random: Random,
	anywhere: boolean,
): Bubble {
	const radius = pickRadius(random);

	return {
		x: random() * width,
		// The first wave fills the screen; later bubbles rise in from below.
		y: anywhere ? random() * height : height + radius + random() * height * 0.6,
		radius,
		// Big bubbles drift slower, like the real thing.
		rise: 18 + 40 * (1 - radius / MAX_RADIUS) * (0.6 + random() * 0.4),
		sway: 6 + random() * 18,
		swaySpeed: 0.4 + random() * 0.8,
		phase: random() * Math.PI * 2,
		film: Math.floor(random() * FILM_COUNT),
		spin: (random() - 0.5) * 0.3,
		angle: random() * Math.PI * 2,
		born: 0,
	};
}

export function createField(width: number, height: number, random: Random): Field {
	const bubbles = Array.from({ length: bubbleCount(width, height) }, () =>
		spawnBubble(width, height, random, true),
	);

	return { width, height, bubbles };
}

/** Moves every bubble by `dt` seconds; one that floats off the top is replaced from below. */
export function stepField(field: Field, dt: number, random: Random): void {
	const step = Math.min(dt, 0.1);

	field.bubbles = field.bubbles.map((bubble) => {
		if (bubble.y + bubble.radius < 0) return spawnBubble(field.width, field.height, random, false);

		return {
			...bubble,
			y: bubble.y - bubble.rise * step,
			phase: bubble.phase + bubble.swaySpeed * step,
			angle: bubble.angle + bubble.spin * step,
			born: Math.min(1, bubble.born + step / FADE_IN_SECONDS),
		};
	});
}

/** Where to draw it this frame: the sway is added here, never stored. */
export function drawX(bubble: Bubble): number {
	return bubble.x + Math.sin(bubble.phase) * bubble.sway;
}
