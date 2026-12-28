import { describe, it, expect, beforeEach } from '@jest/globals';
import { Collections, SourceApp, StatementType } from '@freedi/shared-types';
import { FakeFirestore } from '../userFeed/__tests__/fakeFirestore';

let mockDb = new FakeFirestore();

jest.mock('../index', () => ({
	get db() {
		return mockDb;
	},
}));
jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('../statements/history/isResearchEnabled', () => ({
	isResearchEnabledForTopParent: jest.fn(() => Promise.resolve(false)),
}));
jest.mock('../evaluation/topAnswerSync', () => ({
	syncTopAnswersOnOptionUpdated: jest.fn(() => Promise.resolve()),
	syncTopAnswersOnOptionDeleted: jest.fn(() => Promise.resolve()),
}));

import { updateParentOnChildDelete, updateParentOnChildUpdate } from '../fn_statement_updates';

/** Real handlers: what `statementHistory` holds after a chat message is hidden or deleted. */

type Doc = Record<string, unknown>;
type Handler = (event: unknown) => Promise<void>;

const T0 = 1_800_000_000_000;
const message = (more: Doc = {}): Doc => ({
	statementId: 'm1',
	statement: 'secret',
	statementType: StatementType.statement,
	sourceApp: SourceApp.CHAT,
	parentId: 'group',
	topParentId: 'group',
	parents: ['group'],
	creatorId: 'u1',
	creator: { uid: 'u1', displayName: 'Dana' },
	createdAt: T0,
	lastUpdate: T0,
	...more,
});
const paragraph = (more: Doc = {}): Doc =>
	message({ statementId: 'p1', parentId: 'm1', statementType: StatementType.paragraph, ...more });

const historyOf = (id: string) => `${Collections.statements}/${id}/${Collections.statementHistory}`;
const seedHistory = (id: string): void => {
	mockDb.seed(historyOf(id), 'text', { source: 'text-change', statementBefore: 'older secret' });
	mockDb.seed(historyOf(id), 'numbers', { source: 'snapshot' });
};

/** The document is as it is now, which may be later than the event. */
async function update(before: Doc, after: Doc, now: Doc | null = after): Promise<void> {
	if (now) mockDb.seed(Collections.statements, now.statementId as string, now);
	await (updateParentOnChildUpdate as unknown as Handler)({
		data: { before: { data: () => before }, after: { data: () => after } },
	});
}
async function remove(deleted: Doc): Promise<void> {
	await (updateParentOnChildDelete as unknown as Handler)({ data: { data: () => deleted } });
}

describe('fn_statement_updates → text of withdrawn chat messages', () => {
	beforeEach(() => {
		mockDb = new FakeFirestore();
		mockDb.seed(Collections.statements, 'group', { statementId: 'group', parentId: 'top' });
	});

	it('still keeps the old text of an edit', async () => {
		await update(message(), message({ statement: 'better' }));
		expect(mockDb.size(historyOf('m1'))).toBe(1);
	});

	it.each([
		['a deleted message', message(), { statement: '', deletedAt: T0 }],
		['a hidden message', message(), { statement: '', hiddenAt: T0 }],
		['a paragraph of a hidden message', paragraph(), { statement: '', hide: true }],
	])('keeps no text of %s, and erases that of earlier edits', async (_, before, change) => {
		const id = before.statementId as string;
		seedHistory(id);
		await update(before, { ...before, ...change });
		expect(mockDb.read(historyOf(id), 'text')).toBeUndefined();
		expect(mockDb.size(historyOf(id))).toBe(1);
	});

	it('keeps no text of an edit whose event comes after the delete', async () => {
		const edited = message({ statement: 'better' });
		await update(message(), edited, message({ statement: '', deletedAt: T0 }));
		expect(mockDb.size(historyOf('m1'))).toBe(0);
	});

	it('leaves other apps as they were: hidden with its text, or emptied', async () => {
		const other = message({ sourceApp: SourceApp.MAIN });
		seedHistory('m1');
		await update(other, { ...other, statement: 'better', hide: true });
		await update(other, { ...other, statement: '' });
		expect(mockDb.read(historyOf('m1'), 'text')).toBeDefined();
		expect(mockDb.size(historyOf('m1'))).toBe(4);
	});

	it('erases the history of a deleted chat paragraph', async () => {
		seedHistory('p1');
		await remove(paragraph());
		expect(mockDb.read(historyOf('p1'), 'text')).toBeUndefined();
	});

	it('asks the message when a deleted paragraph does not say that it is of the chat', async () => {
		const unmarked = paragraph({ sourceApp: undefined });
		seedHistory('p1');
		mockDb.seed(Collections.statements, 'm1', message());
		await remove(unmarked);
		expect(mockDb.read(historyOf('p1'), 'text')).toBeDefined();
		mockDb.seed(Collections.statements, 'm1', message({ statement: '', deletedAt: T0 }));
		await remove(unmarked);
		expect(mockDb.read(historyOf('p1'), 'text')).toBeUndefined();
	});
});
