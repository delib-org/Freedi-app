import { ALLOWED_ORIGINS } from '../cors';

describe('ALLOWED_ORIGINS', () => {
	it.each([
		'https://app.wizcol.com',
		'https://join.wizcol.com',
		'https://mc.wizcol.com',
		'https://sign.wizcol.com',
	])('lets the live site %s call the functions that use the list', (origin) => {
		expect(ALLOWED_ORIGINS).toContain(origin);
	});
});
