import { describe, expect, it } from 'vitest';
import { isNoise } from '../sentryNoise';

describe('isNoise', () => {
	it('drops a storage failure and an empty event', () => {
		const storage = new Error('Internal error opening backing store for indexedDB.open');
		expect(
			isNoise(
				{ exception: { values: [{ value: storage.message }] } },
				{ originalException: storage },
			),
		).toBe(true);
		expect(isNoise({}, {})).toBe(true);
	});

	it('keeps a message such as an entry report, and a real error', () => {
		expect(isNoise({ message: 'class entry ok' }, {})).toBe(false);
		const bug = new Error('x is not a function');
		expect(
			isNoise(
				{ exception: { values: [{ type: 'TypeError', value: bug.message }] } },
				{ originalException: bug },
			),
		).toBe(false);
	});
});
