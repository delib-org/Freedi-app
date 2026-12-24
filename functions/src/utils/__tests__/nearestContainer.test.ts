import type { Firestore } from 'firebase-admin/firestore';
import { Collections, Statement, StatementType } from '@freedi/shared-types';
import { createFakeDb, FakeDb } from '../../progress/__tests__/fakeDb';
import {
	becameContainer,
	levelsUpToContainer,
	MAX_LEVELS_TO_CONTAINER,
	nearestContainerAbove,
} from '../nearestContainer';

let fake: FakeDb;

const seed = (statementId: string, parentId: string, statementType: StatementType, more = {}) => {
	const statement = { statementId, parentId, statementType, ...more };
	fake.seed(Collections.statements, statementId, statement);

	return statement;
};
const levels = (statement: ReturnType<typeof seed>) =>
	levelsUpToContainer(fake.db as unknown as Firestore, statement);

beforeEach(() => {
	fake = createFakeDb();
	seed('space', 'top', StatementType.group);
	seed('q', 'space', StatementType.question);
});

describe('levelsUpToContainer', () => {
	it('is empty for a question, which answers for itself', async () => {
		expect(await levels(seed('q2', 'q', StatementType.question))).toEqual([]);
	});

	it('stops at the question above a message under an answer', async () => {
		seed('answer', 'q', StatementType.option);
		expect(await levels(seed('m', 'answer', StatementType.statement))).toEqual(['answer', 'q']);
	});

	it('stops at an answer opened as a document', async () => {
		seed('doc', 'q', StatementType.option, { isDocument: true });
		expect(await levels(seed('p', 'doc', StatementType.paragraph))).toEqual(['doc']);
	});

	it('ends on a missing level', async () => {
		expect(await levels(seed('lost', 'gone', StatementType.option))).toEqual([]);
	});

	it('ends on a loop', async () => {
		seed('a', 'b', StatementType.option);
		expect(await levels(seed('b', 'a', StatementType.option))).toEqual(['a']);
	});

	it('gives up after a fixed number of levels', async () => {
		seed('n0', 'q', StatementType.statement);
		for (let i = 1; i < 20; i++) seed(`n${i}`, `n${i - 1}`, StatementType.statement);
		expect(await levels(seed('deep', 'n19', StatementType.statement))).toHaveLength(
			MAX_LEVELS_TO_CONTAINER,
		);
	});
});

describe('nearestContainerAbove', () => {
	const above = (statement: ReturnType<typeof seed>) =>
		nearestContainerAbove(fake.db as unknown as Firestore, statement);

	it('looks past an answer to the question above it', async () => {
		seed('answer', 'q', StatementType.option);
		expect(await above(seed('sub', 'answer', StatementType.question))).toBe('q');
	});

	it('names no answer as a container when the levels above are missing', async () => {
		seed('answer', 'gone', StatementType.option);
		expect(await above(seed('sub', 'answer', StatementType.question))).toBeUndefined();
	});
});

describe('becameContainer', () => {
	const option = { statementType: StatementType.option, parentId: 'q' } as Statement;
	const question = { ...option, statementType: StatementType.question } as Statement;

	it('is true only when an item turns into a container', () => {
		expect(becameContainer(option, question)).toBe(true);
		expect(becameContainer(option, { ...option, isDocument: true } as Statement)).toBe(true);
		expect(becameContainer(question, option)).toBe(false);
		expect(becameContainer(question, question)).toBe(false);
		expect(becameContainer(undefined, question)).toBe(false);
	});
});
