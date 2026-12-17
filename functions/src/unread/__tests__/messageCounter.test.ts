import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import type { Firestore } from 'firebase-admin/firestore';
import { StatementType } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';

jest.mock('firebase-admin/firestore', () => ({
	FieldPath: class {
		path: string;
		constructor(...parts: string[]) {
			this.path = parts.join('/');
		}
	},
	FieldValue: { increment: (n: number) => ({ __increment: n }) },
}));
jest.mock('../../utils/errorHandling', () => ({ logError: jest.fn() }));

import { logError } from '../../utils/errorHandling';
import {
	counterAncestorIds,
	isCountableMessage,
	recordMessageCreated,
	recordMessageDeleted,
} from '../messageCounter';

interface FakeRef {
	path: string;
	update: jest.Mock<(data: unknown) => Promise<void>>;
	get: () => Promise<{ ref: FakeRef; exists: boolean }>;
}

function makeDb(
	options: {
		existingSubs?: string[];
		batchFails?: boolean;
		missing?: string[];
		seen?: Record<string, { count: number; at: number }>;
	} = {},
) {
	const reads: string[] = [];
	const markUpdates: unknown[][] = [];
	const refs = new Map<string, FakeRef>();
	const refFor = (path: string): FakeRef => {
		if (!refs.has(path)) {
			refs.set(path, {
				path,
				get: async () => {
					reads.push(path);

					return { ref: refFor(path), exists: (options.existingSubs ?? []).includes(path) };
				},
				update: jest.fn(async () => {
					if (options.missing?.includes(path)) {
						throw Object.assign(new Error('not found'), { code: 5 });
					}
				}),
			});
		}

		return refs.get(path) as FakeRef;
	};
	const batchUpdates: Array<{ path: string; data: unknown }> = [];
	const db = {
		collection: (name: string) => ({ doc: (id: string) => refFor(`${name}/${id}`) }),
		runTransaction: jest.fn(async (run: (transaction: unknown) => Promise<void>) =>
			run({
				get: async () => ({ data: () => options.seen && { seen: options.seen } }),
				update: (...args: unknown[]) => markUpdates.push(args),
			}),
		),
		batch: () => ({
			update: (ref: FakeRef, data: unknown) => batchUpdates.push({ path: ref.path, data }),
			commit: jest.fn(async () => {
				if (options.batchFails) throw new Error('NOT_FOUND');
			}),
		}),
	};

	return { db: db as unknown as Firestore, batchUpdates, refs, reads, markUpdates };
}

function message(overrides: Partial<Statement> = {}): Statement {
	return {
		statementId: 'm1',
		parentId: 'q1',
		topParentId: 'space',
		parents: ['space', 'q1'],
		statementType: StatementType.statement,
		creatorId: 'alice',
		...overrides,
	} as Statement;
}

describe('isCountableMessage', () => {
	it('counts chat messages and answers only', () => {
		expect(isCountableMessage({ statementType: StatementType.statement })).toBe(true);
		expect(isCountableMessage({ statementType: StatementType.option })).toBe(true);
		expect(isCountableMessage({ statementType: StatementType.paragraph })).toBe(false);
		expect(isCountableMessage({ statementType: StatementType.question })).toBe(false);
		expect(isCountableMessage({ statementType: StatementType.group })).toBe(false);
	});
});

describe('counterAncestorIds', () => {
	it('merges parents and parentId without duplicates', () => {
		expect(counterAncestorIds(message())).toEqual(['space', 'q1']);
	});

	it('skips the top sentinel and the statement itself', () => {
		expect(
			counterAncestorIds({ statementId: 'm1', parentId: 'top', parents: ['top', 'm1'] }),
		).toEqual([]);
	});

	it('works when parents is missing', () => {
		expect(counterAncestorIds({ statementId: 'm1', parentId: 'q1' })).toEqual(['q1']);
	});
});

describe('recordMessageCreated', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('increments every ancestor and the sender’s mark on the space', async () => {
		const { db, batchUpdates } = makeDb({ existingSubs: ['statementsSubscribe/alice--space'] });
		await recordMessageCreated(db, message());

		expect(batchUpdates).toEqual([
			{ path: 'statements/space', data: { descendantMessageCount: { __increment: 1 } } },
			{ path: 'statements/q1', data: { descendantMessageCount: { __increment: 1 } } },
			{ path: 'statementsSubscribe/alice--space', data: { seenMessageCount: { __increment: 1 } } },
		]);
	});

	it('raises only the marks the sender already has below the space', async () => {
		const { db, markUpdates } = makeDb({ seen: { q1: { count: 4, at: 1 } } });
		await recordMessageCreated(db, message({ parents: ['space', 'q1', 'never-opened'] }));
		expect(markUpdates).toEqual([
			[
				expect.objectContaining({ path: 'readMarks/alice--space' }),
				'lastUpdate',
				expect.any(Number),
				{ path: 'seen/q1' },
				{ count: 5, at: expect.any(Number) },
			],
		]);
	});

	it('writes no marks for a sender who has none', async () => {
		const { db, markUpdates } = makeDb();
		await recordMessageCreated(db, message());
		expect(markUpdates).toEqual([]);
	});

	it('does nothing for a paragraph', async () => {
		const { db, batchUpdates, reads } = makeDb();
		await recordMessageCreated(db, message({ statementType: StatementType.paragraph }));
		expect(batchUpdates).toEqual([]);
		expect(reads).toEqual([]);
	});

	it('does nothing for a top-level statement', async () => {
		const { db, batchUpdates } = makeDb();
		await recordMessageCreated(db, message({ parentId: 'top', parents: [] }));
		expect(batchUpdates).toEqual([]);
	});

	it('falls back to single updates when the batch fails and ignores missing docs', async () => {
		const { db, refs } = makeDb({ batchFails: true, missing: ['statements/space'] });
		await recordMessageCreated(db, message());
		expect(refs.get('statements/q1')?.update).toHaveBeenCalledTimes(1);
		expect(logError).not.toHaveBeenCalled();
	});

	it('still counts the message, and logs, when the sender’s marks fail', async () => {
		const { db, batchUpdates } = makeDb();
		(db as unknown as { runTransaction: () => Promise<never> }).runTransaction = async () => {
			throw new Error('boom');
		};
		await expect(recordMessageCreated(db, message())).resolves.toBeUndefined();
		expect(logError).toHaveBeenCalled();
		expect(batchUpdates).toHaveLength(2);
	});
});

describe('recordMessageDeleted', () => {
	it('decrements every ancestor and leaves subscriptions alone', async () => {
		const { db, batchUpdates, reads } = makeDb();
		await recordMessageDeleted(db, message({ statementType: StatementType.option }));
		expect(batchUpdates.map((u) => u.path)).toEqual(['statements/space', 'statements/q1']);
		expect(batchUpdates[0].data).toEqual({ descendantMessageCount: { __increment: -1 } });
		expect(reads).toEqual([]);
	});

	it('never lowers the count of a class or teacher home', async () => {
		const { db, batchUpdates } = makeDb();
		await recordMessageDeleted(
			db,
			message({
				statementType: StatementType.option,
				parentId: 'q1',
				parents: ['jcClass_c1', 'jcTeacher_t1', 'q1'],
			}),
		);
		expect(batchUpdates.map((u) => u.path)).toEqual(['statements/q1']);
	});

	it('ignores uncountable types', async () => {
		const { db, batchUpdates } = makeDb();
		await recordMessageDeleted(db, message({ statementType: StatementType.paragraph }));
		expect(batchUpdates).toEqual([]);
	});
});
