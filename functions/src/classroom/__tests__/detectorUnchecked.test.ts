import { CLASS_LANGUAGE_FLAGS_COLLECTION } from '@freedi/shared-types';
import { checkLanguage } from '../../fn_profanityChecker';
import { postWithPen } from './penSeed';
import { FakeFirestore } from './fakeFirestore';

/**
 * IA 24.3: "a failure must never accuse a child", and it must not let words
 * through unseen either. The real check, with the model service down, answers
 * `unchecked`: the proposal is published with a mark for the teacher, and no
 * refused-attempt flag names the student.
 */

jest.mock('../../config/gemini', () => ({
	GEMINI_MODEL: 'test-model',
	getGenAI: () => ({
		getGenerativeModel: () => ({
			generateContent: async () => {
				throw new Error('service unavailable');
			},
		}),
	}),
}));

const NOW = 1_000;

describe('the language check when the detector is down', () => {
	it('checkLanguage answers unchecked, not an accusation', async () => {
		await expect(checkLanguage('anything at all')).resolves.toBe('unchecked');
	});

	it('a proposal goes through, marked for the teacher, and nobody is flagged', async () => {
		const fake = new FakeFirestore();
		fake.seed('statements/m', {
			statementId: 'm',
			parentId: 'top',
			statementType: 'question',
			creatorId: 't',
			creator: { uid: 't', displayName: 'T' },
			statementSettings: { lessonPlan: { steps: ['proposals'], stepIndex: 0 } },
		});
		fake.seed('statementsSubscribe/s--m', {
			userId: 's',
			statementId: 'm',
			role: 'member',
			tableId: 'm--1',
			user: { uid: 's', displayName: 'S', isAnonymous: true },
		});
		fake.seed('statements/ch', {
			statementId: 'ch',
			parentId: 'm',
			statementType: 'question',
			statementSettings: { classRole: 'challenge' },
		});
		const res = await postWithPen(
			fake,
			's',
			{ mainId: 'm', proposalId: 'p', text: 'A fine idea' },
			{ detect: checkLanguage, now: () => NOW },
		);
		expect(res).toEqual({ ok: true, proposalId: 'p' });
		expect(fake.list(CLASS_LANGUAGE_FLAGS_COLLECTION)).toHaveLength(0);
		expect(fake.read('statements/p')).toMatchObject({ classLanguageUncheckedAt: NOW });
	});
});
