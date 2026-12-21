import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetDoc = vi.fn();
const mockGetDocs = vi.fn();
const mockWhere = vi.fn((...args: unknown[]) => ({ args }));

vi.mock('../firebase', () => ({
	db: {},
	collection: vi.fn(),
	doc: (_db: unknown, col: string, id: string) => ({ col, id }),
	getDoc: (...args: unknown[]) => mockGetDoc(...args),
	getDocs: (...args: unknown[]) => mockGetDocs(...args),
	setDoc: vi.fn(),
	query: (...args: unknown[]) => ({ args }),
	where: (...args: unknown[]) => mockWhere(...args),
	writeBatch: vi.fn(),
	deleteField: vi.fn(),
}));
vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));
vi.mock('../resilientListeners', () => ({ resilientOnSnapshot: vi.fn() }));
vi.mock('../user', () => ({ getUserState: () => ({ user: null }), ensureUser: vi.fn() }));
vi.mock('../i18n', () => ({
	applyStatementLanguage: vi.fn(),
	releaseForcedLanguage: vi.fn(),
	t: (key: string) => key,
}));
vi.mock('../admin', () => ({ checkAdminStatus: vi.fn(), isAdmin: () => false }));
vi.mock('../lessonLook', () => ({ applyLessonLookOf: vi.fn() }));
vi.mock('../userEvaluations', () => ({ getEffectiveEvaluation: vi.fn(), setEvaluation: vi.fn() }));

import { getMainStatement, getSubQuestions, loadMainStatement } from '../store';

const exists = (data: Record<string, unknown>) => ({ exists: () => true, data: () => data });
const question = (id: string) => ({ data: () => ({ statementId: id }) });

describe('loadMainStatement reads the lesson and its questions together (S4)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('starts the question list before the lesson has answered', async () => {
		let answerLesson: (value: unknown) => void = () => undefined;
		mockGetDoc.mockReturnValue(new Promise((resolve) => (answerLesson = resolve)));
		mockGetDocs.mockResolvedValue({ docs: [question('q1')] });

		const loading = loadMainStatement('m1');

		expect(mockGetDoc).toHaveBeenCalledTimes(1);
		expect(mockGetDocs).toHaveBeenCalledTimes(1);
		answerLesson(exists({ statementId: 'm1' }));
		await loading;
		expect(getMainStatement()?.statementId).toBe('m1');
		expect(getSubQuestions().map((q) => q.statementId)).toEqual(['q1']);
	});

	it("asks for the open scope and the lesson's own id, as a root", async () => {
		mockGetDoc.mockResolvedValue(exists({ statementId: 'm1' }));
		mockGetDocs.mockResolvedValue({ docs: [] });

		await loadMainStatement('m1');

		const scopeCall = mockWhere.mock.calls.find((call) => call[0] === 'accessScope');
		expect(scopeCall?.[2]).toEqual(expect.arrayContaining(['m1']));
		expect(mockGetDocs).toHaveBeenCalledTimes(1);
	});

	it('reads the list again when the lesson carries a scope of its own', async () => {
		mockGetDoc.mockResolvedValue(exists({ statementId: 'm1', accessScope: 'other-scope' }));
		mockGetDocs.mockResolvedValue({ docs: [] });

		await loadMainStatement('m1');

		expect(mockGetDocs).toHaveBeenCalledTimes(2);
	});

	it('a lesson that is not there is "not a lesson", whatever the list said', async () => {
		mockGetDoc.mockResolvedValue({ exists: () => false });
		mockGetDocs.mockRejectedValue(
			Object.assign(new Error('denied'), { code: 'permission-denied' }),
		);

		await expect(loadMainStatement('gone')).resolves.toBeUndefined();
		expect(getMainStatement()).toBeNull();
	});

	it('a list that fails for a lesson that exists is an error, as before', async () => {
		mockGetDoc.mockResolvedValue(exists({ statementId: 'm1' }));
		mockGetDocs.mockRejectedValue(
			Object.assign(new Error('denied'), { code: 'permission-denied' }),
		);

		await expect(loadMainStatement('m1')).rejects.toMatchObject({ code: 'permission-denied' });
	});

	it('a lesson that fails to load is an error', async () => {
		mockGetDoc.mockRejectedValue(Object.assign(new Error('denied'), { code: 'permission-denied' }));
		mockGetDocs.mockResolvedValue({ docs: [] });

		await expect(loadMainStatement('m1')).rejects.toMatchObject({ code: 'permission-denied' });
	});
});
