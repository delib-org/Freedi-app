import { Statement, StatementType } from '@freedi/shared-types';
import { signLinkFor } from '../signLink';

type Fixture = Partial<Statement> & { signSettings?: unknown };

function make(statementId: string, extra: Fixture = {}): Statement {
	return {
		statementId,
		statement: statementId,
		statementType: StatementType.option,
		creatorId: 'author',
		parentId: 'q',
		topParentId: 'top',
		createdAt: 1,
		lastUpdate: 1,
		...extra,
	} as Statement;
}

const doc = (id: string, extra: Fixture = {}): Statement =>
	make(id, { isDocument: true, ...extra });
const docUrl = (id: string): string => expect.stringMatching(new RegExp(`/doc/${id}$`));
const listUrl = (id: string): string => expect.stringMatching(new RegExp(`/documents/${id}$`));

describe('signLinkFor', () => {
	it('links a document option to its document', () => {
		expect(signLinkFor(doc('d1'))).toEqual({ url: docUrl('d1'), kind: 'document' });
	});

	it('links a statement of type document', () => {
		const statement = make('d2', { statementType: StatementType.document });

		expect(signLinkFor(statement)).toEqual({ url: docUrl('d2'), kind: 'document' });
	});

	it('links a question that is itself a document', () => {
		const statement = make('q1', { statementType: StatementType.question, isDocument: true });

		expect(signLinkFor(statement)).toEqual({ url: docUrl('q1'), kind: 'document' });
	});

	it('shows a draft to its author only', () => {
		const draft = doc('d3', { researchIsDraft: true });

		expect(signLinkFor(draft, [], 'author')).not.toBeNull();
		expect(signLinkFor(draft, [], 'other')).toBeNull();
		expect(signLinkFor(draft)).toBeNull();
	});

	it('gives nothing for a hidden document', () => {
		expect(signLinkFor(doc('d4', { hide: true }), [], 'author')).toBeNull();
	});

	it('links a question to the documents list when it holds the first document of a family', () => {
		const question = make('q2', { statementType: StatementType.question });
		const first = doc('f1', { signSettings: { researchMode: true } });

		expect(signLinkFor(question, [first])).toEqual({ url: listUrl('q2'), kind: 'documents' });
	});

	it('does not link the list when the family child is a sister pointing elsewhere', () => {
		const question = make('q3', { statementType: StatementType.question });
		const sister = doc('s1', {
			signSettings: { researchMode: true },
			researchFirstDocumentId: 'elsewhere',
		});

		expect(signLinkFor(question, [sister])).toEqual({ url: docUrl('s1'), kind: 'document' });
	});

	it('links a question with one plain document child to that document', () => {
		const question = make('q4', { statementType: StatementType.question });

		expect(signLinkFor(question, [doc('only'), make('plain')])).toEqual({
			url: docUrl('only'),
			kind: 'document',
		});
	});

	it('gives nothing for a question with two plain documents', () => {
		const question = make('q5', { statementType: StatementType.question });

		expect(signLinkFor(question, [doc('a'), doc('b')])).toBeNull();
	});

	it('ignores draft children for people who are not the author', () => {
		const question = make('q6', { statementType: StatementType.question });
		const draft = doc('dr', { researchIsDraft: true });

		expect(signLinkFor(question, [draft], 'other')).toBeNull();
		expect(signLinkFor(question, [draft], 'author')).toEqual({
			url: docUrl('dr'),
			kind: 'document',
		});
	});

	it('never treats a paragraph as a document', () => {
		const paragraph = make('p1', { statementType: StatementType.paragraph, isDocument: true });

		expect(signLinkFor(paragraph)).toBeNull();
	});

	it('gives nothing for an ordinary question or option', () => {
		expect(
			signLinkFor(make('q7', { statementType: StatementType.question }), [make('o1')]),
		).toBeNull();
		expect(signLinkFor(make('o2'))).toBeNull();
	});
});
