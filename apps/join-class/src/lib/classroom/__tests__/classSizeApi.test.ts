import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockBatchSet = vi.fn();
const mockBatchCommit = vi.fn();
const mockGetDocs = vi.fn();
const mockGetDoc = vi.fn();
const mockCallable = vi.fn();
const mockCallableOptions = vi.fn();

vi.mock('../../firebase', () => ({
	db: {},
	functions: {},
	doc: (_db: unknown, col: string, id: string) => ({ col, id }),
	collection: (_db: unknown, col: string) => col,
	query: (...args: unknown[]) => args,
	where: (...args: unknown[]) => args,
	getDoc: (...args: unknown[]) => mockGetDoc(...args),
	getDocs: (...args: unknown[]) => mockGetDocs(...args),
	writeBatch: () => ({ set: mockBatchSet, commit: mockBatchCommit }),
	httpsCallable: (_fn: unknown, _name: string, options: unknown) => {
		mockCallableOptions(options);

		return (data: unknown) => mockCallable(data);
	},
}));
vi.mock('../../sentry', () => ({ captureException: vi.fn() }));

import {
	ClassSizeRecalcError,
	ClassSizeSaveError,
	fillDefaultClassSize,
	saveClassSize,
	writeClassSize,
	writeClassSizeOnNewLesson,
} from '../classSizeApi';
import { DEFAULT_CLASS_SIZE, RECALCULATE_CONCURRENCY } from '../classSize';

/** getDocs answers by the queried parent: options of a question, or the lesson's questions. */
function answerWith(byParent: Record<string, unknown[]>): void {
	mockGetDocs.mockImplementation(async (q: unknown[]) => {
		const clauses = q.slice(1) as unknown[][];
		const parent = clauses.find((c) => c[0] === 'parentId')?.[2] as string;

		return { docs: (byParent[parent] ?? []).map((data) => ({ data: () => data })) };
	});
}

let existingDocs: Record<string, unknown> = {};
const rated = { evaluation: { numberOfEvaluators: 3 } };
const unrated = { evaluation: { numberOfEvaluators: 0 } };

describe('class size writes', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockBatchCommit.mockResolvedValue(undefined);
		mockCallable.mockResolvedValue({ data: { success: true } });
		mockGetDoc.mockImplementation(async (ref: { id: string }) => ({
			data: () => existingDocs[ref.id],
		}));
	});

	it('writes N on the lesson and on each question in one batch', async () => {
		await writeClassSize('m1', ['q1', 'q2'], 28);

		expect(mockBatchSet).toHaveBeenCalledTimes(3);
		expect(mockBatchSet.mock.calls.map((c) => (c[0] as { id: string }).id)).toEqual([
			'm1',
			'q1',
			'q2',
		]);
		for (const call of mockBatchSet.mock.calls) {
			expect(call[1]).toMatchObject({ evaluationSettings: { targetPopulation: 28 } });
			expect(call[2]).toEqual({ merge: true });
		}
		expect(mockBatchCommit).toHaveBeenCalledTimes(1);
	});

	it('adds evaluationUI only where the doc has none, and never overwrites an existing one', async () => {
		existingDocs = {
			m1: { evaluationSettings: { evaluationUI: 'voting', maxVotesPerUser: 3 } },
			q1: {},
			q2: { evaluationSettings: { evaluationUI: 'suggestions' } },
		};

		await writeClassSize('m1', ['q1', 'q2'], 28);

		const byId = Object.fromEntries(
			mockBatchSet.mock.calls.map((c) => [(c[0] as { id: string }).id, c[1]]),
		);
		expect(byId.m1.evaluationSettings).toEqual({ targetPopulation: 28 });
		expect(byId.q1.evaluationSettings).toEqual({
			targetPopulation: 28,
			evaluationUI: 'suggestions',
		});
		expect(byId.q2.evaluationSettings).toEqual({ targetPopulation: 28 });
		existingDocs = {};
	});

	it('a new lesson: empty input writes 40 on the lesson and its questions', async () => {
		answerWith({ m1: [{ statementId: 'q1' }, { statementId: 'q2' }] });

		const size = await writeClassSizeOnNewLesson('m1', '');

		expect(size).toBe(40);
		expect(mockBatchSet).toHaveBeenCalledTimes(3);
		expect(mockBatchSet.mock.calls[1][1]).toMatchObject({
			evaluationSettings: { targetPopulation: 40 },
		});
	});

	it('a new lesson: a failed write is a save error', async () => {
		answerWith({ m1: [] });
		mockBatchCommit.mockRejectedValue(new Error('permission-denied'));

		await expect(writeClassSizeOnNewLesson('m1', '30')).rejects.toBeInstanceOf(ClassSizeSaveError);
	});
});

describe('saveClassSize (the console settings save path)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockBatchCommit.mockResolvedValue(undefined);
		mockCallable.mockResolvedValue({ data: { success: true } });
		mockGetDoc.mockImplementation(async (ref: { id: string }) => ({
			data: () => existingDocs[ref.id],
		}));
	});

	it('saves, then recalculates once per question that has ratings', async () => {
		answerWith({ q1: [rated, unrated], q2: [unrated], q3: [rated] });

		const size = await saveClassSize('m1', ['q1', 'q2', 'q3'], '25');

		expect(size).toBe(25);
		expect(mockCallableOptions).toHaveBeenCalledWith({ timeout: 310_000 });
		expect(mockCallable).toHaveBeenCalledTimes(2);
		expect(mockCallable).toHaveBeenCalledWith({ statementId: 'q1' });
		expect(mockCallable).toHaveBeenCalledWith({ statementId: 'q3' });
	});

	it('emptying the row means 40 and still recalculates', async () => {
		answerWith({ q1: [rated] });

		expect(await saveClassSize('m1', ['q1'], '')).toBe(40);
		expect(mockBatchSet.mock.calls[0][1]).toMatchObject({
			evaluationSettings: { targetPopulation: 40 },
		});
		expect(mockCallable).toHaveBeenCalledTimes(1);
	});

	it('recalculates nothing when no question has ratings', async () => {
		answerWith({ q1: [unrated] });

		await saveClassSize('m1', ['q1'], '30');

		expect(mockCallable).not.toHaveBeenCalled();
	});

	it('a failed save is a save error and nothing is recalculated', async () => {
		mockBatchCommit.mockRejectedValue(new Error('permission-denied'));
		answerWith({ q1: [rated] });

		await expect(saveClassSize('m1', ['q1'], '30')).rejects.toBeInstanceOf(ClassSizeSaveError);
		expect(mockCallable).not.toHaveBeenCalled();
	});

	it('a refused recalculation is reported, the other questions still run', async () => {
		answerWith({ q1: [rated], q2: [rated] });
		mockCallable.mockRejectedValueOnce({ code: 'functions/permission-denied' });

		const failure = await saveClassSize('m1', ['q1', 'q2'], '30').catch((e: unknown) => e);

		expect(failure).toBeInstanceOf(ClassSizeRecalcError);
		expect((failure as ClassSizeRecalcError).failedQuestionIds).toEqual(['q1']);
		expect(mockCallable).toHaveBeenCalledTimes(2);
	});

	it('rescores several questions at once, never more than the cap', async () => {
		const ids = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7'];
		answerWith(Object.fromEntries(ids.map((id) => [id, [rated]])));
		let running = 0;
		let peak = 0;
		mockCallable.mockImplementation(async () => {
			running += 1;
			peak = Math.max(peak, running);
			await new Promise((resolve) => setTimeout(resolve, 5));
			running -= 1;

			return { data: { success: true } };
		});

		await saveClassSize('m1', ids, '30');

		expect(mockCallable).toHaveBeenCalledTimes(ids.length);
		expect(peak).toBeGreaterThan(1);
		expect(peak).toBeLessThanOrEqual(RECALCULATE_CONCURRENCY);
	});

	it('reports every refused question in the order given, even when they finish out of order', async () => {
		const ids = ['q1', 'q2', 'q3', 'q4'];
		answerWith(Object.fromEntries(ids.map((id) => [id, [rated]])));
		const delays: Record<string, number> = { q1: 20, q2: 1, q3: 10, q4: 1 };
		mockCallable.mockImplementation(async ({ statementId }: { statementId: string }) => {
			await new Promise((resolve) => setTimeout(resolve, delays[statementId]));
			if (statementId === 'q1' || statementId === 'q4') throw new Error('refused');

			return { data: { success: true } };
		});

		const failure = await saveClassSize('m1', ids, '30').catch((e: unknown) => e);

		expect(failure).toBeInstanceOf(ClassSizeRecalcError);
		expect((failure as ClassSizeRecalcError).failedQuestionIds).toEqual(['q1', 'q4']);
		expect(mockCallable).toHaveBeenCalledTimes(4);
	});

	it('fills a lesson without a number with the default, on the lesson and its questions, and rescores rated ones', async () => {
		existingDocs = {};
		answerWith({
			lesson: [{ statementId: 'q1' }, { statementId: 'q2' }],
			q1: [rated],
			q2: [unrated],
		});

		const size = await fillDefaultClassSize('lesson');

		expect(size).toBe(DEFAULT_CLASS_SIZE);
		const written = mockBatchSet.mock.calls.map((c) => [
			(c[0] as { id: string }).id,
			(c[1] as { evaluationSettings: { targetPopulation: number } }).evaluationSettings
				.targetPopulation,
		]);
		expect(written).toEqual([
			['lesson', DEFAULT_CLASS_SIZE],
			['q1', DEFAULT_CLASS_SIZE],
			['q2', DEFAULT_CLASS_SIZE],
		]);
		expect(mockCallable).toHaveBeenCalledTimes(1);
		expect(mockCallable).toHaveBeenCalledWith({ statementId: 'q1' });
	});
});
