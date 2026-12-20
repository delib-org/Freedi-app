// The shared setup replaces valibot with a stub; these tests are about the real rules.
jest.unmock('valibot');

import { safeParse } from 'valibot';
import { AppFeedbackRequestSchema, isPlausiblePhone, phoneNeedsFirstName } from '../appFeedback';

const base = { app: 'class', message: 'The button did not work' };

/** The field names of every issue, as the client and the callable read them. */
function issuePaths(input: unknown): string[] {
	const parsed = safeParse(AppFeedbackRequestSchema, input);

	return parsed.success
		? []
		: parsed.issues.map((issue) => (issue.path ?? []).map((p) => String(p.key)).join('.'));
}

describe('AppFeedbackRequestSchema', () => {
	it.each([
		['no contact at all', base],
		['an email without a name', { ...base, email: 'dana@example.com' }],
		['a phone with a first name', { ...base, phone: '050-123 4567', firstName: 'Dana' }],
		['both', { ...base, phone: '+972 50 1234567', firstName: 'Dana', email: 'dana@example.com' }],
	])('accepts %s', (_label, input) => {
		expect(issuePaths(input)).toEqual([]);
	});

	it('refuses a bad phone, email, message and unknown app by field', () => {
		expect(issuePaths({ ...base, phone: 'call me', firstName: 'Dana' })).toContain('phone');
		expect(issuePaths({ ...base, email: 'dana@' })).toContain('email');
		expect(issuePaths({ ...base, message: '   ' })).toContain('message');
		expect(issuePaths({ ...base, app: 'other' })).toContain('app');
	});

	it('refuses a statement id that would change the document path', () => {
		expect(issuePaths({ ...base, context: { statementId: 'a/b/c' } })).toEqual([
			'context.statementId',
		]);
	});
});

describe('isPlausiblePhone', () => {
	it.each(['0501234567', '+972-50-123-4567', '(03) 123 4567'])('accepts %s', (phone) => {
		expect(isPlausiblePhone(phone)).toBe(true);
	});

	it.each(['', '12345', '1234567890123456', '050<b>1234567', '05+01234567'])(
		'refuses "%s"',
		(phone) => {
			expect(isPlausiblePhone(phone)).toBe(false);
		},
	);
});

describe('phoneNeedsFirstName', () => {
	it.each([
		[{ phone: '0501234567' }, true],
		[{ phone: '0501234567', firstName: '  ' }, true],
		[{ phone: '0501234567', firstName: 'Dana' }, false],
		[{ phone: '  ' }, false],
		[{}, false],
	])('%j -> %s', (contact, expected) => {
		expect(phoneNeedsFirstName(contact)).toBe(expected);
	});
});
