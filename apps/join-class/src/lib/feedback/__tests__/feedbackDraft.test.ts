import { describe, expect, it } from 'vitest';
import { emptyDraft, problemOf, problemOfError } from '../feedbackDraft';

const written = { ...emptyDraft(), message: 'The button is stuck' };

describe('problemOf', () => {
	it.each([
		[{}, null],
		[{ message: '  ' }, 'empty'],
		[{ message: 'x'.repeat(4001) }, 'long'],
		[{ email: 'dana@' }, 'email'],
		[{ email: 'dana@example.com' }, null],
		[{ phone: 'abc' }, 'phone'],
		[{ phone: '050-1234567' }, 'name'],
		[{ phone: '050-1234567', firstName: ' ' }, 'name'],
		[{ phone: '050-1234567', firstName: 'Dana' }, null],
	])('%j -> %s', (change, expected) => {
		expect(problemOf({ ...written, ...change })).toBe(expected);
	});
});

describe('problemOfError', () => {
	it.each([
		[{ code: 'functions/resource-exhausted' }, 'limit'],
		[{ code: 'functions/unavailable' }, 'offline'],
		[{ code: 'auth/network-request-failed' }, 'offline'],
		[{ code: 'functions/invalid-argument', message: 'firstName' }, 'name'],
		[{ code: 'functions/invalid-argument', message: 'context.screen' }, 'generic'],
		[null, 'generic'],
	])('%j -> %s', (error, expected) => {
		expect(problemOfError(error)).toBe(expected);
	});
});
