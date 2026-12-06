import { describe, it, expect } from 'vitest';
import { classLinks, tablesLinks } from '../activityLinks';
import { parseQuestionRef } from '../questionRef';

describe('tablesLinks', () => {
	it('builds the host and participant links', () => {
		expect(tablesLinks('tA123', 'https://tables.example.com')).toEqual({
			admin: 'https://tables.example.com/host/sessions/tA123',
			participant: 'https://tables.example.com/sessions/tA123',
		});
	});

	it('ignores a trailing slash on the base', () => {
		expect(tablesLinks('tA123', 'https://tables.example.com/').admin).toBe(
			'https://tables.example.com/host/sessions/tA123',
		);
	});

	it('round-trips through parseQuestionRef', () => {
		const { admin, participant } = tablesLinks('tAbLe1234567', 'https://tables.example.com');

		expect(parseQuestionRef(admin)).toEqual({ kind: 'tableAssignment', id: 'tAbLe1234567' });
		expect(parseQuestionRef(participant)).toEqual({ kind: 'tableAssignment', id: 'tAbLe1234567' });
	});
});

describe('classLinks', () => {
	it('builds the teacher and student links', () => {
		expect(classLinks('mid12345', 'https://class.example.com')).toEqual({
			admin: 'https://class.example.com/t/mid12345',
			participant: 'https://class.example.com/m/mid12345',
		});
	});

	it('round-trips through parseQuestionRef as a statement', () => {
		const { admin, participant } = classLinks('lEsSoN123456', 'https://class.example.com');

		expect(parseQuestionRef(admin)).toEqual({ kind: 'statement', id: 'lEsSoN123456' });
		expect(parseQuestionRef(participant)).toEqual({ kind: 'statement', id: 'lEsSoN123456' });
	});
});
