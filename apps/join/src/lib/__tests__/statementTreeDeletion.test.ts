import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockCallable = vi.fn();
const mockHttpsCallable = vi.fn((_functions: unknown, _name: string) => mockCallable);

vi.mock('../firebase', () => ({
	functions: { _functions: true },
	httpsCallable: (functions: unknown, name: string) => mockHttpsCallable(functions, name),
}));

import {
	DELETE_STATEMENT_TREE_CALLABLE,
	deleteStatementTree,
	isPermissionDenied,
} from '../statementTreeDeletion';

beforeEach(() => {
	mockCallable.mockReset();
	mockHttpsCallable.mockClear();
});

describe('deleteStatementTree', () => {
	it('calls the callable on the app functions instance with only the id', async () => {
		mockCallable.mockResolvedValueOnce({ data: { deleted: 3 } });

		await expect(deleteStatementTree('opt-1')).resolves.toBe(3);
		expect(mockHttpsCallable).toHaveBeenCalledWith(
			{ _functions: true },
			DELETE_STATEMENT_TREE_CALLABLE,
		);
		expect(mockCallable).toHaveBeenCalledWith({ statementId: 'opt-1' });
	});

	it('resolves to 0 when the statement was already gone', async () => {
		mockCallable.mockResolvedValueOnce({ data: { deleted: 0 } });

		await expect(deleteStatementTree('gone')).resolves.toBe(0);
	});
});

describe('isPermissionDenied', () => {
	it('recognises the callable refusal', () => {
		expect(isPermissionDenied({ code: 'functions/permission-denied' })).toBe(true);
	});

	it('does not treat other failures as a refusal', () => {
		expect(isPermissionDenied({ code: 'functions/internal' })).toBe(false);
		expect(isPermissionDenied(new Error('network'))).toBe(false);
		expect(isPermissionDenied(null)).toBe(false);
		expect(isPermissionDenied('permission-denied')).toBe(false);
	});
});
