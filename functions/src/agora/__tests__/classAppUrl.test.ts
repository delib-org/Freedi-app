import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { classAccessRequestUrl, classTeacherHomeUrl } from '../classAppUrl';

const ORIGINAL = process.env.CLASS_APP_URL;

describe('classAppUrl', () => {
	beforeEach(() => {
		delete process.env.CLASS_APP_URL;
	});

	afterAll(() => {
		if (ORIGINAL === undefined) delete process.env.CLASS_APP_URL;
		else process.env.CLASS_APP_URL = ORIGINAL;
	});

	it('defaults to class.wizcol.com', () => {
		expect(classTeacherHomeUrl()).toBe('https://class.wizcol.com/t');
		expect(classAccessRequestUrl()).toBe('https://class.wizcol.com/teach/request');
		expect(classAccessRequestUrl('s 1')).toBe(
			'https://class.wizcol.com/teach/request?school=s%201',
		);
	});

	it('honors CLASS_APP_URL', () => {
		process.env.CLASS_APP_URL = 'https://class.example.org/';

		expect(classTeacherHomeUrl()).toBe('https://class.example.org/t');
	});
});
