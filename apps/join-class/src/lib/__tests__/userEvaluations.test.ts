import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Statement } from '@freedi/shared-types';

const setDoc = vi.hoisted(() => vi.fn());
let user: Record<string, unknown> | null = null;

vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));
vi.mock('../firebase', () => ({
	db: {},
	collection: vi.fn(),
	doc: (_db: unknown, _c: string, id: string) => ({ id }),
	setDoc,
	query: vi.fn(),
	where: vi.fn(),
}));
vi.mock('../resilientListeners', () => ({ resilientOnSnapshot: vi.fn() }));
vi.mock('../user', () => ({ getUserState: () => ({ user }) }));
vi.mock('../newSolutionsBuffer', () => ({ unhighlightOption: vi.fn() }));

import { setEvaluation } from '../userEvaluations';

const option = { statementId: 'o1', parentId: 'q1' } as Statement;

describe('setEvaluation', () => {
	beforeEach(() => {
		setDoc.mockReset();
		user = { uid: 'u1', displayName: 'Dana', email: 'dana@example.com', isAnonymous: false };
	});

	it('never writes the email on the shared evaluation doc', async () => {
		await setEvaluation(option, 1);
		const data = setDoc.mock.calls[0][1] as { evaluator: Record<string, unknown> };

		expect(data.evaluator.uid).toBe('u1');
		expect('email' in data.evaluator).toBe(false);
	});

	it('says so when it cannot write (no parent, no user, a score out of range)', async () => {
		await expect(setEvaluation({ statementId: 'o2' } as Statement, 1)).rejects.toThrow();
		await expect(setEvaluation(option, 99)).rejects.toThrow();
		user = null;
		await expect(setEvaluation(option, 1)).rejects.toThrow();
		expect(setDoc).not.toHaveBeenCalled();
	});
});
