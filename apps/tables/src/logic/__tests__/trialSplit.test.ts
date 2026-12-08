import { describe, expect, it } from 'vitest';
import { canComputeNow } from '../trialSplit';

describe('canComputeNow', () => {
	it('computes the real seating once registration is closed or published, in any mode', () => {
		expect(canComputeNow({ status: 'registrationClosed', mode: 'ranked' })).toBe(true);
		expect(canComputeNow({ status: 'published', mode: 'ranked' })).toBe(true);
		expect(canComputeNow({ status: 'registrationClosed', mode: 'direct' })).toBe(true);
	});

	it('lets a ranked session try a split while registration is still open', () => {
		expect(canComputeNow({ status: 'registrationOpen', mode: 'ranked' })).toBe(true);
	});

	it('never computes a direct session while open, nor a draft or ended one', () => {
		expect(canComputeNow({ status: 'registrationOpen', mode: 'direct' })).toBe(false);
		expect(canComputeNow({ status: 'draft', mode: 'ranked' })).toBe(false);
		expect(canComputeNow({ status: 'ended', mode: 'ranked' })).toBe(false);
	});
});
