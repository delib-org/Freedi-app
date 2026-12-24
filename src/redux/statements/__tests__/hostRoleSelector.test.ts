import { configureStore } from '@reduxjs/toolkit';
import {
	Role,
	StatementType,
	type Statement,
	type StatementSubscription,
} from '@freedi/shared-types';
import {
	setStatement,
	setStatementSubscription,
	statementsSlice,
} from '@/redux/statements/statementsSlice';
import { hostRoleSelector } from '../hostRoleSelector';

type Level = [id: string, parentId: string, type: StatementType, more?: Partial<Statement>];

/** space -> q -> answer -> message -> reply, and q -> sub (a question) -> subAnswer */
const TREE: Level[] = [
	['space', 'top', StatementType.group],
	['q', 'space', StatementType.question],
	['answer', 'q', StatementType.option],
	['message', 'answer', StatementType.statement],
	['reply', 'message', StatementType.statement],
	['sub', 'q', StatementType.question],
	['subAnswer', 'sub', StatementType.option],
];

function roleOf(statementId: string, roles: Record<string, Role>, tree: Level[] = TREE) {
	const store = configureStore({
		reducer: { statements: statementsSlice.reducer },
		middleware: (getDefault) => getDefault({ serializableCheck: false }),
	});
	tree.forEach(([id, parentId, statementType, more]) =>
		store.dispatch(
			setStatement({
				statementId: id,
				parentId,
				statementType,
				topParentId: 'space',
				statement: id,
				lastUpdate: 1,
				...more,
			} as Statement),
		),
	);
	Object.entries(roles).forEach(([id, role]) =>
		store.dispatch(
			setStatementSubscription({
				statementsSubscribeId: `me--${id}`,
				statementId: id,
				userId: 'me',
				role,
				lastUpdate: 1,
				statement: { statementId: id },
			} as StatementSubscription),
		),
	);

	return hostRoleSelector(statementId)(store.getState());
}

describe('hostRoleSelector', () => {
	it.each([
		['answer', 'q'],
		['message', 'q'],
		['answer', 'space'],
		['message', 'space'],
		['message', 'answer'],
		['reply', 'space'],
		['reply', 'answer'],
	])('makes a person a host of the %s through their role on the %s', (id, hosted) => {
		expect(roleOf(id, { [hosted]: Role.admin })).toBe(Role.admin);
	});

	it('answers for a question with the person’s own record only', () => {
		expect(roleOf('sub', { q: Role.admin })).toBeUndefined();
		expect(roleOf('sub', { sub: Role.member, q: Role.admin })).toBe(Role.member);
	});

	it('looks no further up than the database rules do', () => {
		expect(roleOf('reply', { q: Role.admin })).toBeUndefined();
	});

	it('stops at the nearest question', () => {
		expect(roleOf('subAnswer', { q: Role.admin })).toBeUndefined();
	});

	it('keeps the person’s own role when nothing above makes them a host', () => {
		expect(roleOf('answer', { answer: Role.member, q: Role.member })).toBe(Role.member);
		expect(roleOf('answer', {})).toBeUndefined();
	});

	it('treats an answer opened as a document as its own level', () => {
		const tree: Level[] = [
			['space', 'top', StatementType.group],
			['doc', 'q', StatementType.option, { isDocument: true }],
		];
		expect(roleOf('doc', { q: Role.admin }, tree)).toBeUndefined();
	});

	it('survives a loop and a level that is not loaded', () => {
		const loop: Level[] = [
			['a', 'b', StatementType.option],
			['b', 'a', StatementType.option],
		];
		expect(roleOf('a', {}, loop)).toBeUndefined();
		expect(roleOf('unknown', {})).toBeUndefined();
	});
});
