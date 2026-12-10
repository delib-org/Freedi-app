import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Statement } from '@freedi/shared-types';

const mockGetDocs = vi.fn();
const mockCallable = vi.fn();
const mockHttpsCallable = vi.fn((_functions: unknown, _name: string) => mockCallable);

vi.mock('../firebase', () => ({
	db: {},
	functions: { _functions: true },
	collection: vi.fn(() => ({ _collection: 'statements' })),
	getDocs: (...args: unknown[]) => mockGetDocs(...args),
	query: vi.fn((...parts: unknown[]) => ({ _query: parts })),
	where: vi.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
	httpsCallable: (functions: unknown, name: string) => mockHttpsCallable(functions, name),
}));

const mockIsAdmin = vi.fn(() => true);
vi.mock('../admin', () => ({
	isAdmin: () => mockIsAdmin(),
	canEditOption: () => true,
}));

import { planSubQuestionDeletion, deleteSubQuestion } from '../subQuestionDeletion';

const sub = { statementId: 'sq' } as Statement;

beforeEach(() => {
	mockGetDocs.mockReset();
	mockCallable.mockReset();
	mockHttpsCallable.mockClear();
	mockIsAdmin.mockReturnValue(true);
});

describe('planSubQuestionDeletion', () => {
	it('counts the direct answers with one read', async () => {
		mockGetDocs.mockResolvedValueOnce({ size: 2, docs: [] });
		await expect(planSubQuestionDeletion(sub)).resolves.toEqual({ answers: 2 });
		expect(mockGetDocs).toHaveBeenCalledTimes(1);
	});
});

describe('deleteSubQuestion', () => {
	it('refuses non-admins without calling the server', async () => {
		mockIsAdmin.mockReturnValue(false);
		await expect(deleteSubQuestion(sub)).rejects.toThrow('Not authorized');
		expect(mockCallable).not.toHaveBeenCalled();
	});

	it('asks fn_joinDeleteStatementTree to delete the tree and returns its count', async () => {
		mockCallable.mockResolvedValueOnce({ data: { deleted: 7 } });
		await expect(deleteSubQuestion(sub)).resolves.toBe(7);
		expect(mockHttpsCallable).toHaveBeenCalledWith(
			{ _functions: true },
			'fn_joinDeleteStatementTree',
		);
		expect(mockCallable).toHaveBeenCalledWith({ statementId: 'sq' });
		// Nothing is read or deleted from the browser.
		expect(mockGetDocs).not.toHaveBeenCalled();
	});

	it('passes a permission-denied refusal on to the dialog', async () => {
		const denied = Object.assign(new Error('denied'), { code: 'functions/permission-denied' });
		mockCallable.mockRejectedValueOnce(denied);
		await expect(deleteSubQuestion(sub)).rejects.toBe(denied);
	});
});
