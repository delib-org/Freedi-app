import { describe, it, expect, jest } from '@jest/globals';
import type { Firestore } from 'firebase-admin/firestore';
import { deleteReadMarksOfSpace } from '../deleteReadMarks';

function makeDb(pages: number[]) {
	const deleted: string[] = [];
	const where = jest.fn();
	const query = {
		where: (...args: unknown[]) => {
			where(...args);

			return query;
		},
		limit: () => query,
		get: async () => {
			const size = pages.shift() ?? 0;

			return {
				size,
				empty: size === 0,
				docs: Array.from({ length: size }, (_, i) => ({ ref: `m${i}` })),
			};
		},
	};
	const db = {
		collection: () => query,
		batch: () => ({ delete: (ref: string) => deleted.push(ref), commit: async () => undefined }),
	} as unknown as Firestore;

	return { db, deleted, where };
}

describe('deleteReadMarksOfSpace', () => {
	it('deletes every page of marks of that space', async () => {
		const { db, deleted, where } = makeDb([500, 2]);
		await expect(deleteReadMarksOfSpace(db, 'space')).resolves.toBe(502);
		expect(deleted).toHaveLength(502);
		expect(where).toHaveBeenCalledWith('topParentId', '==', 'space');
	});

	it('does nothing when nobody read it', async () => {
		const { db, deleted } = makeDb([]);
		await expect(deleteReadMarksOfSpace(db, 'space')).resolves.toBe(0);
		expect(deleted).toEqual([]);
	});
});
