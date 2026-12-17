import { describe, it, expect, jest } from '@jest/globals';
import type { Firestore } from 'firebase-admin/firestore';
import { MAX_READ_MARKS } from '@freedi/shared-types';

jest.mock('firebase-admin/firestore', () => ({ getFirestore: jest.fn() }));

import { backfillReadMarks, mergeMarks } from '../backfillReadMarks';

const NOW = 1_800_000_000_000;
type Stored = Record<string, unknown>;

function field(source: Stored, path: string): unknown {
	return path
		.split('.')
		.reduce<unknown>((value, key) => (value as Stored | undefined)?.[key], source);
}

function makeDb(subs: Stored[], store = new Map<string, Stored>()) {
	const query = {
		where: () => query,
		orderBy: () => query,
		limit: () => query,
		startAfter: () => query,
		get: async () => ({ docs: subs.map((sub) => ({ get: (path: string) => field(sub, path) })) }),
	};
	const db = {
		collection: () => ({ ...query, doc: (id: string) => ({ id }) }),
		runTransaction: async (run: (transaction: unknown) => Promise<number>) =>
			run({
				get: async (ref: { id: string }) => ({ data: () => store.get(ref.id) }),
				set: (ref: { id: string }, data: Stored) => store.set(ref.id, data),
			}),
	} as unknown as Firestore;

	return { db, store };
}

const sub = (statementId: string, seenMessageCount: number, extra: Stored = {}): Stored => ({
	userId: 'u1',
	statementId,
	seenMessageCount,
	parentId: 'q',
	topParentId: 'space',
	lastReadTimestamp: 50,
	...extra,
});

describe('backfillReadMarks', () => {
	it('dry run counts and writes nothing', async () => {
		const { db, store } = makeDb([sub('a', 3), sub('b', 4)]);
		const report = await backfillReadMarks(db, false, NOW);
		expect(report).toMatchObject({ documents: 1, marksToWrite: 2, documentsWritten: 0 });
		expect(store.size).toBe(0);
	});

	it('gathers one person’s marks for a space in one document, and repeats safely', async () => {
		const { db, store } = makeDb([sub('a', 3), sub('b', 4)]);
		await backfillReadMarks(db, true, NOW);
		expect(store.get('u1--space')).toEqual({
			userId: 'u1',
			topParentId: 'space',
			seen: { a: { count: 3, at: 50 }, b: { count: 4, at: 50 } },
			lastUpdate: NOW,
		});
		const second = await backfillReadMarks(db, true, NOW + 1);
		expect(second).toMatchObject({ marksToWrite: 0, documentsWritten: 0 });
	});

	it('never lowers a mark the new app has written', async () => {
		const stored = { seen: { a: { count: 9, at: 70 } } };
		const { db, store } = makeDb([sub('a', 3)], new Map([['u1--space', stored]]));
		await backfillReadMarks(db, true, NOW);
		expect(store.get('u1--space')).toBe(stored);
	});

	it('leaves spaces alone and reports records with no space', async () => {
		const { db, store } = makeDb([
			sub('space', 3, { parentId: 'top' }),
			sub('lost', 3, { topParentId: undefined }),
		]);
		const report = await backfillReadMarks(db, true, NOW);
		expect(report).toMatchObject({ onSpaces: 1, withoutSpace: 1, documents: 0 });
		expect(store.size).toBe(0);
	});
});

describe('mergeMarks', () => {
	it('keeps the most recently read marks at the cap', () => {
		const stored = Object.fromEntries(
			Array.from({ length: MAX_READ_MARKS }, (_, i) => [`s${i}`, { count: 1, at: i + 1 }]),
		);
		const { seen } = mergeMarks(stored, {
			fresh: { count: 1, at: NOW },
			ancient: { count: 1, at: 0 },
		});
		expect(Object.keys(seen)).toHaveLength(MAX_READ_MARKS);
		expect(seen.fresh).toBeDefined();
		expect(seen.s0).toBeUndefined();
		expect(seen.ancient).toBeUndefined();
	});
});
