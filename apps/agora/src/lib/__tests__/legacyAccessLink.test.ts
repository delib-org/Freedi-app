import { describe, expect, it } from 'vitest';
import { hashAddressOf } from '../legacyAccessLink';

describe('hashAddressOf', () => {
	it('keeps the school of an old sign-up link', () => {
		expect(hashAddressOf('/teach/request', '?school=s1', '')).toBe('/#!/teach/request?school=s1');
		expect(hashAddressOf('/teach/', '', '')).toBe('/#!/teach');
	});

	it('leaves every other address alone', () => {
		expect(hashAddressOf('/', '?world=village', '')).toBeNull();
		expect(hashAddressOf('/teach', '', '#!/teach')).toBeNull();
		expect(hashAddressOf('/other', '', '')).toBeNull();
	});
});
