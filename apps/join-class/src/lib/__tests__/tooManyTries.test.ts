import { describe, expect, it } from 'vitest';
import { isTooManyTries } from '../tooManyTries';

describe('isTooManyTries', () => {
	it('knows the rate limit of the code lookup', () => {
		expect(isTooManyTries({ code: 'functions/resource-exhausted' })).toBe(true);
		expect(isTooManyTries({ code: 'resource-exhausted' })).toBe(true);
	});

	it('leaves every other failure to the offline message', () => {
		expect(isTooManyTries({ code: 'functions/unavailable' })).toBe(false);
		expect(isTooManyTries(new Error('network'))).toBe(false);
		expect(isTooManyTries(null)).toBe(false);
	});
});
