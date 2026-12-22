import { describe, expect, it } from 'vitest';
import { landingPlace, offsetOf } from '../rankDrag';

const boxes = [0, 50, 100].map((top) => ({ top, height: 40 }));

describe('dragging a pick', () => {
	it('lands where its middle passed the others', () => {
		expect(landingPlace(boxes, 0, 0)).toBe(0);
		expect(landingPlace(boxes, 0, 60)).toBe(1);
		expect(landingPlace(boxes, 0, 900)).toBe(2);
		expect(landingPlace(boxes, 2, -60)).toBe(1);
		expect(landingPlace(boxes, 2, -900)).toBe(0);
	});

	it('moves the rows between out of the way, and no other', () => {
		const down = { from: 0, to: 1, dy: 60, step: 50 };
		expect([0, 1, 2].map((i) => offsetOf(down, i))).toEqual([60, -50, 0]);
		const up = { from: 2, to: 1, dy: -60, step: 50 };
		expect([0, 1, 2].map((i) => offsetOf(up, i))).toEqual([0, 50, -60]);
	});
});
