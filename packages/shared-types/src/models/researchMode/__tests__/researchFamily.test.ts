import { StatementType } from '../../TypeEnums';
import {
	isDocumentVisibleTo,
	isPlaceholderQuestion,
	motherQuestionCase,
	firstDocumentOf,
	documentsLeft,
	rankDocuments,
} from '../researchFamily';

describe('the family of a document', () => {
	it('is the document itself for the first one', () => {
		expect(firstDocumentOf({ statementId: 'a' })).toBe('a');
	});
	it('is the first document for a sister', () => {
		expect(firstDocumentOf({ statementId: 'b', researchFirstDocumentId: 'a' })).toBe('a');
	});
});

describe('the mother question', () => {
	const doc = (statement: string, researchIsDraft?: boolean) => ({ statement, researchIsDraft });
	const question = (statement: string) => ({ statement, statementType: StatementType.question });

	it('is a placeholder when it repeats the title of its only document', () => {
		expect(isPlaceholderQuestion({ statement: ' Tomato  plan ' }, [doc('tomato plan')])).toBe(true);
		expect(isPlaceholderQuestion({ statement: '' }, [doc('Tomato plan')])).toBe(true);
	});
	it('is real when worded differently', () => {
		expect(isPlaceholderQuestion({ statement: 'How do we find blight early?' }, [doc('Tomato plan')])).toBe(false);
	});
	it('is real once two documents are published under it', () => {
		expect(isPlaceholderQuestion({ statement: 'Tomato plan' }, [doc('Tomato plan'), doc('Other plan')])).toBe(false);
	});
	it('does not count a draft as a second document', () => {
		expect(isPlaceholderQuestion({ statement: 'Tomato plan' }, [doc('Tomato plan'), doc('Other', true)])).toBe(true);
	});
	it('tells what has to happen', () => {
		expect(motherQuestionCase(question('Why?'), [doc('Plan')])).toBe('ready');
		expect(motherQuestionCase(question('Plan'), [doc('Plan')])).toBe('needs-wording');
		expect(motherQuestionCase({ statement: 'Group', statementType: StatementType.group }, [doc('Plan')])).toBe('needs-question');
		expect(motherQuestionCase(undefined, [doc('Plan')])).toBe('needs-question');
	});
});

describe('who sees a document', () => {
	it('shows a draft to its author only', () => {
		const draft = { creatorId: 'me', researchIsDraft: true };
		expect(isDocumentVisibleTo(draft, 'me')).toBe(true);
		expect(isDocumentVisibleTo(draft, 'you')).toBe(false);
		expect(isDocumentVisibleTo(draft, undefined)).toBe(false);
	});
	it('shows a published one to all, unless hidden', () => {
		expect(isDocumentVisibleTo({ creatorId: 'me' }, 'you')).toBe(true);
		expect(isDocumentVisibleTo({ creatorId: 'me', hide: true }, 'me')).toBe(false);
	});
});

describe('the list', () => {
	it('puts the best rated first and keeps ties in writing order', () => {
		const documents: Array<{ id: string; consensus?: number; createdAt: number }> = [
			{ id: 'a', consensus: 0.1, createdAt: 1 },
			{ id: 'b', consensus: 0.5, createdAt: 2 },
			{ id: 'c', createdAt: 3 },
			{ id: 'd', consensus: 0.1, createdAt: 0 },
		];
		const ranked = rankDocuments(documents);
		expect(ranked.map(({ id }) => id)).toEqual(['b', 'd', 'a', 'c']);
	});
	it('limits each person to three suggestions; the first document does not count', () => {
		const docs = [
			{ creatorId: 'me' },
			{ creatorId: 'me', researchFirstDocumentId: 'x' },
			{ creatorId: 'me', researchFirstDocumentId: 'x' },
			{ creatorId: 'you', researchFirstDocumentId: 'x' },
		];
		expect(documentsLeft(docs, 'me')).toBe(1);
		expect(documentsLeft([...docs, { creatorId: 'me', researchFirstDocumentId: 'x' }, { creatorId: 'me', researchFirstDocumentId: 'x' }], 'me')).toBe(0);
	});
});
