import type { Statement } from '@freedi/shared-types';

const NOW = 1_800_000_000_000;

let created: Array<Record<string, unknown>> = [];
let questions: Record<string, Record<string, unknown>> = {};
let state: Record<string, unknown> | undefined;
const processed = new Set<string>();
const savedStates: Array<Record<string, unknown>> = [];

/** In-memory `statements` range query with paging, enough for the scan. */
function createdQuery() {
	let min = -Infinity;
	let max = Infinity;
	let size = Infinity;
	const build = (after: number | null): Record<string, unknown> => ({
		where: (_field: string, op: string, value: number) => {
			if (op === '>=') min = value;
			if (op === '<=') max = value;

			return build(after);
		},
		orderBy: () => build(after),
		select: () => build(after),
		limit: (n: number) => {
			size = n;

			return build(after);
		},
		startAfter: (doc: { index: number }) => build(doc.index),
		get: async () => {
			const rows = created
				.filter((s) => (s.createdAt as number) >= min && (s.createdAt as number) <= max)
				.map((s, index) => ({ index, data: () => s }))
				.filter((row) => after === null || row.index > after)
				.slice(0, size);

			return { docs: rows };
		},
	});

	return build(null);
}

jest.mock('firebase-admin/firestore', () => ({
	getFirestore: () => ({
		collection: (name: string) => {
			if (name === 'synthesisSweepState') {
				return {
					doc: () => ({
						get: async () => ({ exists: state !== undefined, data: () => state }),
						set: async (next: Record<string, unknown>) => {
							savedStates.push(next);
						},
					}),
				};
			}
			if (name === '_liveSynthProcessed') {
				return {
					doc: (id: string) => ({
						id,
						set: async () => {
							processed.add(id);
						},
					}),
				};
			}

			return {
				where: (...args: [string, string, number]) =>
					(createdQuery().where as (...a: unknown[]) => unknown)(...args),
				doc: (id: string) => ({
					get: async () => ({ exists: id in questions, data: () => questions[id] }),
				}),
			};
		},
		getAll: async (...refs: Array<{ id: string }>) =>
			refs.map((ref) => ({ id: ref.id, exists: processed.has(ref.id) })),
	}),
}));

jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const mockEnqueueItem = jest.fn();
const mockEnsureQueueRun = jest.fn();
jest.mock('../../queue/enqueue', () => ({
	enqueueItem: (...args: unknown[]) => mockEnqueueItem(...args),
	ensureQueueRun: (...args: unknown[]) => mockEnsureQueueRun(...args),
}));

import {
	GRACE_MS,
	MAX_LOOKBACK_MS,
	MAX_PAGES_PER_RUN,
	OVERLAP_MS,
	PAGE_SIZE,
	recoverMissedOptions,
	shouldHaveBeenProcessed,
} from '../recoverMissedOptions';

const option = (id: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
	statementId: id,
	statementType: 'option',
	parentId: 'q1',
	createdAt: NOW - 10 * 60_000,
	...extra,
});

beforeEach(() => {
	created = [];
	questions = { q1: { statementId: 'q1', questionSettings: { questionType: 'mass-consensus' } } };
	state = undefined;
	processed.clear();
	savedStates.length = 0;
	mockEnqueueItem.mockReset().mockResolvedValue('item');
	mockEnsureQueueRun.mockReset().mockResolvedValue(undefined);
});

const queuedIds = (): string[] => mockEnqueueItem.mock.calls.map(([item]) => item.optionId);

describe('recoverMissedOptions', () => {
	it('queues only the options the live trigger never finished, and wakes a worker', async () => {
		created = [option('done'), option('lost1'), option('lost2')];
		processed.add('done');

		const result = await recoverMissedOptions(NOW);

		expect(queuedIds()).toEqual(['lost1', 'lost2']);
		expect(mockEnsureQueueRun).toHaveBeenCalledWith('q1', 2, 'selective');
		expect(result).toEqual({ scanned: 3, requeued: 2, failedQuestions: 0 });
	});

	it('does not queue the same option twice across runs', async () => {
		created = [option('lost')];
		await recoverMissedOptions(NOW);
		await recoverMissedOptions(NOW);

		expect(queuedIds()).toEqual(['lost']);
	});

	it('leaves questions without continuous synthesis alone', async () => {
		questions = { q1: { statementId: 'q1' } };
		created = [option('a')];

		await recoverMissedOptions(NOW);

		expect(mockEnqueueItem).not.toHaveBeenCalled();
	});

	it('gives the live trigger its grace period and caps the lookback', async () => {
		created = [
			option('too-old', { createdAt: NOW - MAX_LOOKBACK_MS - 1 }),
			option('too-fresh', { createdAt: NOW - GRACE_MS + 1 }),
		];

		const result = await recoverMissedOptions(NOW);

		expect(result.scanned).toBe(0);
		expect(savedStates[0].scanFrom).toBe(NOW - GRACE_MS - OVERLAP_MS);
	});

	it('keeps the window open when a question fails, and still serves the others', async () => {
		questions.q2 = { ...questions.q1, statementId: 'q2' };
		created = [option('a'), option('b', { parentId: 'q2' })];
		mockEnqueueItem.mockImplementation(async ({ questionId }) => {
			if (questionId === 'q1') throw new Error('write failed');
		});

		const result = await recoverMissedOptions(NOW);

		expect(result).toMatchObject({ requeued: 1, failedQuestions: 1 });
		expect(processed.has('a')).toBe(false);
		expect(savedStates).toHaveLength(0);
	});

	it('resumes after the last statement read when the page budget runs out', async () => {
		const start = NOW - 60 * 60_000;
		created = Array.from({ length: PAGE_SIZE * MAX_PAGES_PER_RUN + 5 }, (_, i) =>
			option(`s${i}`, { statementType: 'statement', createdAt: start + i }),
		);

		const result = await recoverMissedOptions(NOW);

		expect(result.scanned).toBe(PAGE_SIZE * MAX_PAGES_PER_RUN);
		expect(savedStates[0].scanFrom).toBe(start + PAGE_SIZE * MAX_PAGES_PER_RUN - 1);
	});
});

describe('shouldHaveBeenProcessed', () => {
	it.each([
		['a question', { statementType: 'question' }],
		['a top-level statement', { parentId: 'top' }],
		['a cluster', { isCluster: true }],
		['a hidden option', { hide: true }],
		['an option holding members', { integratedOptions: ['x'] }],
		['an option merged in the foreground', { optedOutOfMerge: false }],
	])('rejects %s', (_label, extra) => {
		expect(shouldHaveBeenProcessed(option('a', extra) as unknown as Statement)).toBe(false);
	});

	it('accepts a plain option', () => {
		expect(shouldHaveBeenProcessed(option('a') as unknown as Statement)).toBe(true);
	});
});
