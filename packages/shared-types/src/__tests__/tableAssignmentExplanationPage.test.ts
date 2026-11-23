// setupTests.ts mocks valibot globally; these tests need the real validators.
jest.unmock('valibot');

import { safeParse } from 'valibot';
import {
	TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH,
	TableAssignmentExplanationPageSchema,
	TableAssignmentSettingsSchema,
} from '../models/tableAssignment/tableAssignmentModel';

describe('TableAssignmentExplanationPageSchema', () => {
	it('accepts a title and text, with or without a hero picture', () => {
		expect(
			safeParse(TableAssignmentExplanationPageSchema, { title: 'Welcome', content: 'Hi **all**' })
				.success,
		).toBe(true);
		expect(
			safeParse(TableAssignmentExplanationPageSchema, {
				title: 'Welcome',
				content: '',
				heroImageUrl: 'https://firebasestorage.googleapis.com/x.png',
			}).success,
		).toBe(true);
	});

	it('refuses an empty title, an over-long text and a non-https hero picture', () => {
		expect(
			safeParse(TableAssignmentExplanationPageSchema, { title: '', content: 'x' }).success,
		).toBe(false);
		expect(
			safeParse(TableAssignmentExplanationPageSchema, {
				title: 'T',
				content: 'a'.repeat(TABLE_ASSIGNMENT_EXPLANATION_CONTENT_MAX_LENGTH + 1),
			}).success,
		).toBe(false);
		expect(
			safeParse(TableAssignmentExplanationPageSchema, {
				title: 'T',
				content: 'x',
				heroImageUrl: 'javascript:alert(1)',
			}).success,
		).toBe(false);
	});

	it('is optional on the settings, so older sessions still parse', () => {
		expect(safeParse(TableAssignmentSettingsSchema, { tableSize: 7 }).success).toBe(true);
		expect(
			safeParse(TableAssignmentSettingsSchema, {
				explanationPage: { title: 'T', content: 'x' },
			}).success,
		).toBe(true);
	});
});
