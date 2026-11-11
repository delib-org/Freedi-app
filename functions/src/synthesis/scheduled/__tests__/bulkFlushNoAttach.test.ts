import type { Statement } from '@freedi/shared-types';

/**
 * The bulk flush is a candidate finder: a cosine component may NOMINATE an
 * orphan, but only the normal pipeline (cohesion gate + equivalence judge) may
 * attach it. This file must never call attachOptionToCluster.
 */

jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('firebase-functions/v2/scheduler', () => ({ onSchedule: jest.fn(() => jest.fn()) }));

const statementDocs: Statement[] = [];
jest.mock('firebase-admin/firestore', () => {
	const query: Record<string, unknown> = {};
	query.where = () => query;
	query.limit = () => query;
	query.get = async () => ({ docs: statementDocs.map((d) => ({ data: () => d })) });

	return { getFirestore: jest.fn(() => ({ collection: () => query })) };
});

jest.mock('../../../services/embedding-cache-service', () => ({
	embeddingCache: {
		getBatchEmbeddings: jest.fn(async (ids: string[]) => new Map(ids.map((id) => [id, [1, 0, 0]]))),
	},
}));

const buildCandidateClustersMock = jest.fn();
jest.mock('../../candidateClusters', () => ({
	buildCandidateClusters: (...args: unknown[]) => buildCandidateClustersMock(...args),
}));

const attachMock = jest.fn();
jest.mock('../../pipeline/clusterOps', () => {
	const isCluster = (s: Statement) =>
		Array.isArray(s.integratedOptions) && s.integratedOptions.length > 0;

	return {
		isCluster,
		isSynth: (s: Statement) => isCluster(s) && s.derivedByPipeline === 'synthesis',
		attachOptionToCluster: attachMock,
	};
});

const enqueueItemMock = jest.fn();
const ensureQueueRunMock = jest.fn();
jest.mock('../../queue/enqueue', () => ({
	enqueueItem: (...args: unknown[]) => enqueueItemMock(...args),
	ensureQueueRun: (...args: unknown[]) => ensureQueueRunMock(...args),
}));

import { processParent } from '../fn_synthesisBulkFlush';

const opt = (id: string): Statement =>
	({
		statementId: id,
		statement: id,
		parentId: 'q',
		statementType: 'option',
	}) as unknown as Statement;

beforeEach(() => {
	jest.clearAllMocks();
	statementDocs.length = 0;
	enqueueItemMock.mockResolvedValue('item');
	ensureQueueRunMock.mockResolvedValue(undefined);
});

describe('fn_synthesisBulkFlush.processParent', () => {
	it('never attaches; the two orphans of a component are enqueued for the pipeline', async () => {
		statementDocs.push(
			{
				...opt('synth-1'),
				integratedOptions: ['m1', 'x'],
				derivedByPipeline: 'synthesis',
			} as unknown as Statement,
			opt('m1'),
			opt('m2'),
			opt('m3'),
			opt('filler'),
		);
		buildCandidateClustersMock.mockResolvedValue({
			clusters: [{ memberIds: ['m1', 'm2', 'm3'] }],
			singletonCount: 1,
			edgeCount: 2,
		});

		const result = await processParent('q');

		expect(attachMock).not.toHaveBeenCalled();
		expect(enqueueItemMock).toHaveBeenCalledTimes(2);
		const queued = enqueueItemMock.mock.calls.map((c) => c[0].optionId).sort();
		expect(queued).toEqual(['m2', 'm3']);
		expect(enqueueItemMock.mock.calls[0][0]).toMatchObject({
			questionId: 'q',
			kind: 'process-option',
		});
		expect(ensureQueueRunMock).toHaveBeenCalledWith('q', 2, 'selective');
		expect(result.requeued).toBe(2);
	});

	it('does not nominate orphans toward a topic cluster', async () => {
		statementDocs.push(
			{
				...opt('topic-1'),
				integratedOptions: ['m1', 'x'],
				derivedByPipeline: 'topic-cluster',
			} as unknown as Statement,
			opt('m1'),
			opt('m2'),
			opt('m3'),
			opt('filler'),
		);
		buildCandidateClustersMock.mockResolvedValue({
			clusters: [{ memberIds: ['m1', 'm2', 'm3'] }],
			singletonCount: 1,
			edgeCount: 2,
		});

		await processParent('q');

		expect(attachMock).not.toHaveBeenCalled();
		expect(enqueueItemMock).not.toHaveBeenCalled();
	});
});
