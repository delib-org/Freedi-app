import { describe, expect, it } from 'vitest';
import { resolveSubscriptionName } from '../subscriptionName';

describe('resolveSubscriptionName', () => {
	it('uses the account name', () => {
		expect(resolveSubscriptionName({ displayName: ' Dana ' })).toBe('Dana');
	});

	it('is empty for an anonymous student: the name is confirmed in the form, never copied', () => {
		expect(resolveSubscriptionName({ displayName: null })).toBe('');
		expect(resolveSubscriptionName(null)).toBe('');
	});
});
