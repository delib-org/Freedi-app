import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Statement } from '@freedi/shared-types';

const mockGetDocs = vi.fn();
const mockBatchDelete = vi.fn();
const mockBatchCommit = vi.fn();

vi.mock('../firebase', () => ({
	db: {},
	collection: vi.fn(() => ({ _collection: 'statements' })),
	doc: vi.fn((_db: unknown, _col: string, id: string) => ({ _id: id })),
	getDocs: (...args: unknown[]) => mockGetDocs(...args),
	query: vi.fn((...parts: unknown[]) => ({ _query: parts })),
	where: vi.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
	writeBatch: vi.fn(() => ({
		delete: (...args: unknown[]) => mockBatchDelete(...args),
		commit: () => mockBatchCommit(),
	})),
}));

const mockIsAdmin = vi.fn(() => true);
vi.mock('../admin', () => ({
	isAdmin: () => mockIsAdmin(),
	canEditOption: () => true,
}));

import {
	buildDeletionPlan,
	planSubQuestionDeletion,
	deleteSubQuestion,
} from '../subQuestionDeletion';

function snapOf(ids: string[]): { docs: { id: string }[]; size: number } {
	return { docs: ids.map((id) => ({ id })), size: ids.length };
}

const sub = { statementId: 'sq' } as Statement;

beforeEach(() => {
	mockGetDocs.mockReset();
	mockBatchDelete.mockReset();
	mockBatchCommit.mockReset();
	mockBatchCommit.mockResolvedValue(undefined);
	mockIsAdmin.mockReturnValue(true);
});

describe('buildDeletionPlan', () => {
	it('counts the sub-question and orders deepest first', () => {
		const plan = buildDeletionPlan('sq', [['o1', 'o2'], ['c1'], ['p1']], 2);
		expect(plan.answers).toBe(2);
		expect(plan.total).toBe(5);
		expect(plan.ids).toEqual(['p1', 'c1', 'o1', 'o2', 'sq']);
	});

	it('handles a sub-question with nothing under it', () => {
		expect(buildDeletionPlan('sq', [], 0)).toEqual({ answers: 0, total: 1, ids: ['sq'] });
	});
});

describe('planSubQuestionDeletion', () => {
	it('walks the levels and counts only direct options as answers', async () => {
		// level 1 (options + a paragraph), level 2 (chat), level 3 (none), then the answer count.
		mockGetDocs
			.mockResolvedValueOnce(snapOf(['o1', 'o2', 'para']))
			.mockResolvedValueOnce(snapOf(['c1']))
			.mockResolvedValueOnce(snapOf([]))
			.mockResolvedValueOnce(snapOf(['o1', 'o2']));
		const plan = await planSubQuestionDeletion(sub);
		expect(plan.answers).toBe(2);
		expect(plan.total).toBe(5);
		expect(plan.ids[plan.ids.length - 1]).toBe('sq');
	});
});

describe('deleteSubQuestion', () => {
	it('refuses non-admins without touching Firestore', async () => {
		mockIsAdmin.mockReturnValue(false);
		await expect(deleteSubQuestion(sub)).rejects.toThrow('Not authorized');
		expect(mockGetDocs).not.toHaveBeenCalled();
		expect(mockBatchDelete).not.toHaveBeenCalled();
	});

	it('deletes descendants then the sub-question', async () => {
		mockGetDocs
			.mockResolvedValueOnce(snapOf(['o1']))
			.mockResolvedValueOnce(snapOf([]))
			.mockResolvedValueOnce(snapOf(['o1']));
		const total = await deleteSubQuestion(sub);
		const deleted = mockBatchDelete.mock.calls.map((c) => (c[0] as { _id: string })._id);
		expect(deleted).toEqual(['o1', 'sq']);
		expect(total).toBe(2);
	});
});
