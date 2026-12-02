import type { AgoraCarriedAnswer } from '@freedi/shared-types';
import {
	QuestionRecordPromptInput,
	buildQuestionRecordPrompt,
	questionRecordGroupOf,
} from '../questionRecordPrompt';

function answer(overrides: Partial<AgoraCarriedAnswer>): AgoraCarriedAnswer {
	return { statementId: 'a1', statement: 'Longer breaks', mean: 1, raters: 5, ...overrides };
}

function inputWith(overrides: Partial<QuestionRecordPromptInput>): QuestionRecordPromptInput {
	return {
		question: 'What should change?',
		groups: [{ band: 'emerging', rows: [answer({ consensus: 0.33 })] }],
		raters: 5,
		sessionStudents: 5,
		language: 'he',
		...overrides,
	};
}

describe('questionRecordPrompt', () => {
	describe('questionRecordGroupOf', () => {
		it('takes the students who joined the session as the whole group', () => {
			const group = questionRecordGroupOf({ raters: 12, sessionStudents: 28 });
			expect(group.declaredPopulation).toBe(28);
			expect(group.coverage).toBe('part');
		});

		it('has no group size when the session count is missing or zero', () => {
			expect(questionRecordGroupOf({ raters: 12, sessionStudents: 0 }).coverage).toBe('undefined');
			expect(questionRecordGroupOf({ raters: 12 }).coverage).toBe('undefined');
		});
	});

	describe('buildQuestionRecordPrompt', () => {
		it('gives each answer its raters and average rating, the score marked internal', () => {
			const { user } = buildQuestionRecordPrompt(inputWith({}));
			expect(user).toContain(
				'- [rated by 5 people, average rating +100 on a -100 to +100 scale (very high); internal ranking score 0.33, not for readers] Longer breaks',
			);
			expect(user).not.toContain('C_p');
		});

		it('falls back to the mean when the answer carries no score yet', () => {
			const { user } = buildQuestionRecordPrompt(
				inputWith({ groups: [{ band: 'strong', rows: [answer({ mean: 0.5 })] }] }),
			);
			expect(user).toContain('internal ranking score 0.50');
		});

		it('says how many of the session rated, in Agora words', () => {
			const { user } = buildQuestionRecordPrompt(inputWith({ raters: 12, sessionStudents: 28 }));
			expect(user).toContain('- People who rated at least one answer: 12.');
			expect(user).toContain(
				'- Students who joined this session: 28 people. 12 of 28 rated; 16 have not rated yet.',
			);
		});

		it('says so when the session size is not known', () => {
			const { user } = buildQuestionRecordPrompt(inputWith({ sessionStudents: 0 }));
			expect(user).toContain(
				'- Students who joined this session: NOT DEFINED. It is not known how many students are in the session.',
			);
		});

		it('keeps every band with its brief, in the order given', () => {
			const { user } = buildQuestionRecordPrompt(
				inputWith({
					groups: [
						{ band: 'strong', rows: [answer({ statementId: 'a1', statement: 'First' })] },
						{ band: 'contested', rows: [answer({ statementId: 'a2', statement: 'Second' })] },
					],
				}),
			);
			expect(user).toContain('## band "strong" — the room is firmly behind these');
			expect(user).toContain('## band "contested" — no agreement here');
			expect(user.indexOf('First')).toBeLessThan(user.indexOf('Second'));
		});

		it('never lets a unanimous small class be called weak agreement', () => {
			const { system } = buildQuestionRecordPrompt(inputWith({}));
			expect(system).toContain('NEVER show the internal ranking score');
			expect(system).toContain('Never call it "medium", "moderate" or "partial"');
			expect(system).toContain('Never describe high ratings as weak agreement');
			expect(system).toContain('you may speak about "the group" plainly');
			expect(system).toContain('all 5 participants rated this highly');
			expect(system).toContain('State plainly that this is a small group');
		});

		it('tells a class where only part rated that the rest have not weighed in', () => {
			const { system } = buildQuestionRecordPrompt(inputWith({ raters: 12, sessionStudents: 28 }));
			expect(system).toContain('12 of 28 rated and that the rest have not weighed in yet');
			expect(system).not.toContain('State plainly that this is a small group');
		});

		it('keeps the record shape and the language', () => {
			const { system } = buildQuestionRecordPrompt(inputWith({ language: 'ar' }));
			expect(system).toContain('{"summary": string, "bands": [{"band": string, "text": string}]}');
			expect(system).toContain('in language "ar"');
		});
	});
});
