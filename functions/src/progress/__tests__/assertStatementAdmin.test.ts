import { Collections, Role, Statement, StatementType } from '@freedi/shared-types';
import { createFakeDb, FakeDb } from './fakeDb';

let fake: FakeDb = createFakeDb();

jest.mock('../../db', () => ({
	get db() {
		return fake.db;
	},
}));

import { assertStatementAdmin, findStatementAdminSource } from '../assertStatementAdmin';

/** space -> q -> answer -> message, and q -> sub (a question) -> subAnswer. No host copies anywhere. */
function seedTree(): void {
	const put = (statementId: string, parentId: string, statementType: StatementType, by: string) =>
		fake.seed(Collections.statements, statementId, {
			statementId,
			parentId,
			statementType,
			topParentId: 'space',
			creatorId: by,
		});
	put('space', 'top', StatementType.group, 'owner');
	put('q', 'space', StatementType.question, 'owner');
	put('answer', 'q', StatementType.option, 'author');
	put('message', 'answer', StatementType.statement, 'writer');
	put('sub', 'q', StatementType.question, 'owner');
	put('subAnswer', 'sub', StatementType.option, 'author');
}

const statement = (id: string) => fake.read(Collections.statements, id) as unknown as Statement;
const giveRole = (uid: string, statementId: string, role: Role) =>
	fake.seed(Collections.statementsSubscribe, `${uid}--${statementId}`, {
		userId: uid,
		statementId,
		role,
	});

beforeEach(() => {
	fake = createFakeDb();
	seedTree();
	giveRole('top-host', 'space', Role.admin);
	giveRole('q-host', 'q', Role.admin);
	giveRole('author', 'answer', Role.admin);
	giveRole('member', 'q', Role.member);
});

describe('findStatementAdminSource with no host records on items', () => {
	it.each([
		['top-host', 'answer', 'topSubscription'],
		['top-host', 'message', 'topSubscription'],
		['q-host', 'q', 'subscription'],
		['q-host', 'answer', 'levelAbove'],
		['q-host', 'message', 'levelAbove'],
		['author', 'answer', 'creator'],
		['author', 'message', 'levelAbove'],
		['writer', 'message', 'creator'],
	])('%s administers %s through %s', async (uid, id, source) => {
		expect(await findStatementAdminSource(uid, statement(id))).toBe(source);
	});

	it.each([
		['member', 'answer'],
		['outsider', 'message'],
		['writer', 'answer'],
		['author', 'q'],
	])('%s does not administer %s', async (uid, id) => {
		expect(await findStatementAdminSource(uid, statement(id))).toBeNull();
	});

	it('stops at the nearest question: a host of the question above it gains nothing', async () => {
		expect(await findStatementAdminSource('q-host', statement('subAnswer'))).toBeNull();
	});
});

describe('assertStatementAdmin', () => {
	it('loads the statement by id and says how the caller administers it', async () => {
		await expect(assertStatementAdmin('q-host', 'answer', 'test')).resolves.toMatchObject({
			via: 'levelAbove',
			statement: { statementId: 'answer' },
		});
	});

	it('refuses an outsider', async () => {
		await expect(assertStatementAdmin('outsider', 'answer', 'test')).rejects.toMatchObject({
			code: 'permission-denied',
		});
	});
});
