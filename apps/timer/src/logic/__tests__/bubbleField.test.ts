import {
	FILM_COUNT,
	bubbleCount,
	createField,
	drawX,
	spawnBubble,
	stepField,
} from '../bubbleField';

/** A repeatable random source, so tests never flake. */
function seeded(seed: number): () => number {
	let s = seed;

	return () => {
		s = (s * 16807) % 2147483647;

		return (s - 1) / 2147483646;
	};
}

describe('bubbleField', () => {
	it('scales the number of bubbles with the screen, within bounds', () => {
		expect(bubbleCount(320, 200)).toBe(10);
		expect(bubbleCount(390, 844)).toBe(24);
		expect(bubbleCount(3000, 2000)).toBe(34);
	});

	it('fills the screen at first, then sends new bubbles in from below', () => {
		const random = seeded(7);
		const field = createField(390, 844, random);

		expect(field.bubbles.every((b) => b.y >= 0 && b.y <= 844)).toBe(true);
		const late = spawnBubble(390, 844, random, false);

		expect(late.y).toBeGreaterThan(844);
		expect(late.film).toBeGreaterThanOrEqual(0);
		expect(late.film).toBeLessThan(FILM_COUNT);
	});

	it('rises and fades in over time', () => {
		const random = seeded(3);
		const field = createField(390, 844, random);
		const before = field.bubbles[0];

		stepField(field, 0.5, random);
		const after = field.bubbles[0];

		expect(after.y).toBeLessThan(before.y);
		expect(after.born).toBeGreaterThan(before.born);
	});

	it('replaces a bubble that left the top, keeping the count', () => {
		const random = seeded(11);
		const field = createField(390, 844, random);
		const count = field.bubbles.length;

		field.bubbles[0] = { ...field.bubbles[0], y: -500 };
		stepField(field, 0.016, random);
		expect(field.bubbles).toHaveLength(count);
		expect(field.bubbles[0].y).toBeGreaterThan(844);
	});

	it('caps a long frame, so a tab coming back does not teleport bubbles', () => {
		const random = seeded(5);
		const field = createField(390, 844, random);
		const before = field.bubbles[1];

		stepField(field, 30, random);
		expect(before.y - field.bubbles[1].y).toBeLessThanOrEqual(before.rise * 0.1 + 1e-9);
	});

	it('sways around its line without storing the sway', () => {
		const bubble = spawnBubble(390, 844, seeded(2), true);

		expect(Math.abs(drawX(bubble) - bubble.x)).toBeLessThanOrEqual(bubble.sway);
	});
});
