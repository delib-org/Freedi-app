import type { Statement } from '@freedi/shared-types';

// Mock Firebase admin BEFORE importing the SUT.
jest.mock('firebase-admin/firestore', () => {
	const docMock = jest.fn();
	const collectionMock = jest.fn();

	return {
		getFirestore: jest.fn(() => ({ collection: collectionMock })),
		FieldValue: { arrayUnion: jest.fn() },
		__mocks: { docMock, collectionMock },
	};
});

jest.mock('firebase-functions', () => ({
	logger: {
		info: jest.fn(),
		warn: jest.fn(),
		error: jest.fn(),
		debug: jest.fn(),
	},
}));

jest.mock('../../services/embedding-cache-service', () => ({
	embeddingCache: { getBatchEmbeddings: jest.fn() },
}));

jest.mock('../../services/embedding-service', () => ({
	embeddingService: { generateEmbedding: jest.fn() },
}));

const findSimilarMock = jest.fn();
jest.mock('../../services/vector-search-service', () => ({
	vectorSearchService: { findSimilarByEmbedding: findSimilarMock },
}));

const generateProposalMock = jest.fn();
jest.mock('../../services/integration-ai-service', () => ({
	generateSynthesizedProposal: generateProposalMock,
}));

const recordEventMock = jest.fn();
jest.mock('../liveSynth/auditLog', () => ({
	recordLiveSynthEvent: recordEventMock,
}));

const enqueueRecomputeMock = jest.fn();
const findClustersContainingMemberMock = jest.fn();
jest.mock('../liveSynth/clusterRecompute', () => ({
	enqueueClusterRecompute: enqueueRecomputeMock,
	findClustersContainingMember: findClustersContainingMemberMock,
}));

const ensureEmbeddingMock = jest.fn();
jest.mock('../pipeline/embedding', () => ({
	ensureEmbedding: ensureEmbeddingMock,
}));

const debounceCheckMock = jest.fn();
const debounceMarkMock = jest.fn();
jest.mock('../pipeline/debounce', () => ({
	checkAndUpdateSpawnDebounce: debounceCheckMock,
	markSpawnedNow: debounceMarkMock,
	__INTERNAL: { SPAWN_DEBOUNCE_MS: 60_000, DEBOUNCE_COLLECTION: '_liveSynthDebounce' },
}));

const attachMock = jest.fn();
const spawnMock = jest.fn();
const reviewMock = jest.fn();
const rehomeMock = jest.fn();
jest.mock('../pipeline/clusterOps', () => {
	const isCluster = (s: Statement) =>
		Array.isArray(s.integratedOptions) && s.integratedOptions.length > 0;
	const isSynth = (s: Statement) => isCluster(s) && s.derivedByPipeline === 'synthesis';
	const isTopicCluster = (s: Statement) => isCluster(s) && s.derivedByPipeline !== 'synthesis';

	return {
		isCluster,
		isSynth,
		isTopicCluster,
		attachOptionToCluster: attachMock,
		spawnClusterFromPair: spawnMock,
		queueForReview: reviewMock,
		rehomeMembersIntoSynth: rehomeMock,
	};
});

const nestMock = jest.fn();
const semanticJudgeMock = jest.fn();
jest.mock('../../services/semantic-equivalence-service', () => ({
	judgeSemanticEquivalence: (...args: unknown[]) => semanticJudgeMock(...args),
}));

const assignOptionThemeMock = jest.fn();
jest.mock('../pipeline/nestSynthesis', () => ({
	nestSynthUnderTopic: nestMock,
	assignOptionToTheme: assignOptionThemeMock,
}));

const enqueueItemMock = jest.fn();
const ensureQueueRunMock = jest.fn();
jest.mock('../queue/enqueue', () => ({
	enqueueItem: (...args: unknown[]) => enqueueItemMock(...args),
	ensureQueueRun: (...args: unknown[]) => ensureQueueRunMock(...args),
}));

// Now import the SUT.
import { runSinglePipeline } from '../pipeline/runSinglePipeline';
import { DEFAULT_SYNTHESIS_SETTINGS, MC_DEFAULT_SYNTHESIS_SETTINGS } from '../pipeline/types';
import { embeddingCache } from '../../services/embedding-cache-service';

const getBatchEmbeddingsMock = embeddingCache.getBatchEmbeddings as jest.Mock;

// The option embedding the pipeline sees (from ensureEmbeddingMock) is uniform.
// A vector with alternating ±1 components is orthogonal to it (cosine 0), so it
// stands in for a cluster member that is NOT cohesive with the new option.
const UNIFORM_VEC = Array(1536).fill(0.1);
const ORTHOGONAL_VEC = Array.from({ length: 1536 }, (_, i) => (i % 2 === 0 ? 1 : -1));

function makeOption(overrides: Partial<Statement> = {}): Statement {
	return {
		statementId: 'opt-1',
		statement: 'build more housing',
		parentId: 'q-1',
		statementType: 'option',
		evaluation: { numberOfEvaluators: 5, sumEvaluations: 4 },
		consensus: 0.4,
		...overrides,
	} as unknown as Statement;
}

function makeParent(overrides: Partial<Statement> = {}): Statement {
	return {
		statementId: 'q-1',
		statement: 'what should we do?',
		parentId: 'top',
		statementType: 'question',
		statementSettings: {
			synthesis: { ...DEFAULT_SYNTHESIS_SETTINGS, enabled: true },
		},
		...overrides,
	} as unknown as Statement;
}

/**
 * Parent with the legacy "themes may be born from a pair of raw options" path
 * switched back on. It is OFF by default now — cosine cannot tell whether two
 * raw options share a theme, and that path spawned near-duplicate themes it
 * could not see were redundant. The tests below exercise the path itself, so
 * they opt back into it explicitly.
 */
function makeParentWithOptionPairThemes(): Statement {
	return makeParent({
		statementSettings: {
			synthesis: {
				...DEFAULT_SYNTHESIS_SETTINGS,
				enabled: true,
				spawnThemesFromOptionPairs: true,
			},
		},
	} as unknown as Partial<Statement>);
}

beforeEach(() => {
	jest.clearAllMocks();
	ensureEmbeddingMock.mockResolvedValue(Array(1536).fill(0.1));
	debounceCheckMock.mockResolvedValue(true);
	attachMock.mockResolvedValue({ attached: true, previousMemberCount: 1, newMemberCount: 2 });
	// Default: the option is not yet a member of any cluster.
	findClustersContainingMemberMock.mockResolvedValue([]);
	rehomeMock.mockResolvedValue(undefined);
	nestMock.mockResolvedValue({ nested: false, reason: 'no-candidate-themes' });
	assignOptionThemeMock.mockResolvedValue({ themeId: null, reason: 'no-themes-yet' });
	semanticJudgeMock.mockImplementation(async (pairs: Array<{ pairId: string }>) =>
		pairs.map((p) => ({ pairId: p.pairId, verdict: 'same' })),
	);
	// `jest.clearAllMocks()` clears recorded calls but NOT implementations set with
	// `mockResolvedValue`, so without explicit defaults a test inherits whatever the
	// previous one configured. That is not hypothetical: it made the pass-ordering
	// test read "attached" in a full run and "spawned" in isolation.
	getBatchEmbeddingsMock.mockResolvedValue(new Map<string, number[]>());
	findSimilarMock.mockResolvedValue([]);
	spawnMock.mockResolvedValue({ spawned: false });
	reviewMock.mockResolvedValue(undefined);
	enqueueItemMock.mockResolvedValue('item');
	ensureQueueRunMock.mockResolvedValue(undefined);
});

describe('runSinglePipeline', () => {
	describe('cluster-membership idempotence', () => {
		it('skips when the option is already a member of a live SYNTH (no double-claim)', async () => {
			const option = makeOption();
			findClustersContainingMemberMock.mockResolvedValue([
				{
					statementId: 'cluster-A',
					integratedOptions: ['opt-1'],
					derivedByPipeline: 'synthesis',
					hide: false,
				} as unknown as Statement,
			]);

			const result = await runSinglePipeline({
				option,
				optionId: 'opt-1',
				source: 'synthesizeNow',
			});

			expect(result.action).toBe('skipped');
			expect(result.reason).toContain('already-member-of-cluster:cluster-A');
			// Must not run the attach/spawn passes for an already-merged option.
			expect(findSimilarMock).not.toHaveBeenCalled();
			expect(attachMock).not.toHaveBeenCalled();
			expect(spawnMock).not.toHaveBeenCalled();
		});

		it('still looks for a synthesis when the option only belongs to a TOPIC cluster', async () => {
			// A topic cluster gives a statement a theme, not a meaning. Treating
			// that as terminal ownership is what let the first cluster to touch a
			// statement starve the synthesis layer — the dominant cause of missed
			// pairs on the 100-statement accuracy benchmark.
			const option = makeOption();
			const parent = makeParent();
			findClustersContainingMemberMock.mockResolvedValue([
				{
					statementId: 'topic-A',
					integratedOptions: ['opt-1', 'other'],
					derivedByPipeline: 'topic-cluster',
					hide: false,
				} as unknown as Statement,
			]);
			findSimilarMock.mockResolvedValue([
				{
					statement: { statementId: 'twin', integratedOptions: [] } as unknown as Statement,
					similarity: 0.91,
				},
			]);
			spawnMock.mockResolvedValue({ spawned: true, clusterId: 'new-synth' });

			const result = await runSinglePipeline({
				option,
				parent,
				optionId: 'opt-1',
				source: 'onCreate',
			});

			expect(result.action).toBe('spawned');
			expect(spawnMock).toHaveBeenCalledWith(
				expect.objectContaining({
					mode: 'synth',
					sibling: expect.objectContaining({ statementId: 'twin' }),
				}),
			);
		});

		it('offers a freshly spawned synthesis to a theme (nesting)', async () => {
			// Without this the two layers never meet: a theme holds five distinct
			// ideas, and the moment two of them merge the merge leaves the theme
			// behind. Six of ten themes scored 2/10 on the benchmark for this
			// reason alone, which is what caps the headline score at ~0.73.
			const option = makeOption();
			const parent = makeParent();
			findSimilarMock.mockResolvedValue([
				{
					statement: { statementId: 'twin', integratedOptions: [] } as unknown as Statement,
					similarity: 0.91,
				},
			]);
			spawnMock.mockResolvedValue({ spawned: true, clusterId: 'new-synth' });
			nestMock.mockResolvedValue({
				nested: true,
				topicClusterId: 'theme-transport',
				reason: 'nested',
			});

			const result = await runSinglePipeline({
				option,
				parent,
				optionId: 'opt-1',
				source: 'onCreate',
			});

			expect(result.action).toBe('spawned');
			expect(nestMock).toHaveBeenCalledWith(
				expect.objectContaining({
					synthId: 'new-synth',
					memberIds: expect.arrayContaining(['opt-1', 'twin']),
				}),
			);
			expect(result.reason).toContain('nested under theme-transport');
		});

		it('does not re-theme an option that already belongs to a TOPIC cluster', async () => {
			// It has a theme; Pass 2, Pass 4 and Pass 5 have nothing to add, and a
			// second theme would double-claim it.
			const option = makeOption();
			const parent = makeParent();
			findClustersContainingMemberMock.mockResolvedValue([
				{
					statementId: 'topic-A',
					integratedOptions: ['opt-1', 'other'],
					derivedByPipeline: 'topic-cluster',
					hide: false,
				} as unknown as Statement,
			]);
			findSimilarMock.mockResolvedValue([
				{
					statement: {
						statementId: 'topic-B',
						integratedOptions: ['m1', 'm2'],
						derivedByPipeline: 'topic-cluster',
					} as unknown as Statement,
					similarity: 0.7,
				},
			]);

			const result = await runSinglePipeline({
				option,
				parent,
				optionId: 'opt-1',
				source: 'onCreate',
			});

			expect(result.action).toBe('skipped');
			expect(result.reason).toContain('already-in-topic-cluster');
			expect(attachMock).not.toHaveBeenCalled();
			expect(spawnMock).not.toHaveBeenCalled();
		});

		it('proceeds when the option is only owned by a hidden (reverse-integrated) cluster', async () => {
			const option = makeOption();
			const parent = makeParent();
			findClustersContainingMemberMock.mockResolvedValue([
				{
					statementId: 'cluster-dead',
					integratedOptions: ['opt-1'],
					hide: true,
				} as unknown as Statement,
			]);
			findSimilarMock.mockResolvedValue([]);

			const result = await runSinglePipeline({
				option,
				parent,
				optionId: 'opt-1',
				source: 'synthesizeNow',
				forceProcess: true,
			});

			// Not blocked by the dead cluster; falls through to normal processing.
			expect(result.reason).not.toContain('already-member-of-cluster');
			expect(findSimilarMock).toHaveBeenCalled();
		});
	});

	it('skips when synthesis disabled on parent', async () => {
		const option = makeOption();
		const parent = makeParent({
			statementSettings: {
				synthesis: { ...DEFAULT_SYNTHESIS_SETTINGS, enabled: false },
			},
		});
		findSimilarMock.mockResolvedValue([]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('skipped');
		expect(result.reason).toBe('continuous-synthesis-disabled');
		expect(findSimilarMock).not.toHaveBeenCalled();
	});

	it('skips when below minEvaluators (and forceProcess is off)', async () => {
		// Use an explicit higher minEvaluators on the parent so the option's
		// numberOfEvaluators=1 falls under the bar — the global default is now
		// 1, which would let this option through.
		const option = makeOption({
			evaluation: { numberOfEvaluators: 1, sumEvaluations: 1 },
		} as never);
		const parent = makeParent({
			statementSettings: {
				synthesis: { ...DEFAULT_SYNTHESIS_SETTINGS, enabled: true, minEvaluators: 3 },
			},
		} as never);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('skipped');
		expect(result.reason).toBe('below-min-evaluators');
	});

	it('bypasses threshold check when forceProcess is true', async () => {
		const option = makeOption({
			evaluation: { numberOfEvaluators: 0, sumEvaluations: 0 },
		} as never);
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'selective',
			option,
			parent,
			forceProcess: true,
		});
		expect(result.action).toBe('seeded-singleton');
		expect(ensureEmbeddingMock).toHaveBeenCalled();
	});

	it('attaches to an existing SYNTH when top cosine ≥ attachThreshold and target is a synth', async () => {
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: {
					statementId: 'synth-7',
					integratedOptions: ['opt-a', 'opt-b'],
					derivedByPipeline: 'synthesis',
				} as unknown as Statement,
				similarity: 0.97,
			},
		]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('attached');
		expect(result.clusterId).toBe('synth-7');
		// The attach was decided by the equivalence judge, so an LLM call happened.
		expect(result.llmCalled).toBe(true);
		expect(attachMock).toHaveBeenCalled();
		expect(spawnMock).not.toHaveBeenCalled();
	});

	it('does NOT attach to a synth when the newcomer is a cohesion outlier (snowball brake)', async () => {
		const option = makeOption();
		const parent = makeParent();
		// High direct cosine to the synth (clears attachThreshold via Stage A)...
		findSimilarMock.mockResolvedValue([
			{
				statement: {
					statementId: 'synth-7',
					integratedOptions: ['opt-a', 'opt-b'],
					derivedByPipeline: 'synthesis',
				} as unknown as Statement,
				similarity: 0.97,
			},
		]);
		// ...but the new option is orthogonal to every actual member → fails the
		// centroid floor AND the quorum, so the attach must be withheld.
		getBatchEmbeddingsMock.mockResolvedValue(
			new Map([
				['opt-a', ORTHOGONAL_VEC],
				['opt-b', ORTHOGONAL_VEC],
			]),
		);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).not.toBe('attached');
		expect(attachMock).not.toHaveBeenCalled();
	});

	it('attaches to a synth when the newcomer is cohesive with the members', async () => {
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: {
					statementId: 'synth-7',
					integratedOptions: ['opt-a', 'opt-b'],
					derivedByPipeline: 'synthesis',
				} as unknown as Statement,
				similarity: 0.97,
			},
		]);
		// Members aligned with the new option → centroid cosine ~1, full quorum.
		getBatchEmbeddingsMock.mockResolvedValue(
			new Map([
				['opt-a', UNIFORM_VEC],
				['opt-b', UNIFORM_VEC],
			]),
		);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('attached');
		expect(result.clusterId).toBe('synth-7');
		expect(attachMock).toHaveBeenCalled();
	});

	it('a synth attach needs the semantic judge to say SAME — geometry alone cannot attach', async () => {
		// 4 of 6 false merges on he-seed42-large-formulation were night-bus
		// statements attaching to a peak-frequency synth at cosine 0.899-0.944:
		// in compressed space, distinct ideas clear every geometric gate. Attach
		// was the last placement acting on geometry alone.
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: {
					statementId: 'synth-bus',
					statement: 'Run buses more frequently at peak hours',
					integratedOptions: ['m1', 'm2'],
					derivedByPipeline: 'synthesis',
					isCluster: true,
				} as unknown as Statement,
				similarity: 0.94,
			},
		]);
		semanticJudgeMock.mockResolvedValue([{ pairId: 'x', verdict: 'related' }]);

		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});

		expect(attachMock).not.toHaveBeenCalled();
		expect(result.action).not.toBe('attached');
	});

	it('a refused pairing is not terminal — the next in-band candidate gets a turn', async () => {
		// Measured on he-seed42-large-judged: in compressed 3-large space the
		// top plain candidate was an unrelated neighbour at 0.846 and the true
		// twin ranked one plain-rank below at 0.831. A cannotSynthesize verdict
		// is about ONE pair; ending Pass 2 on it lost the pair entirely.
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: {
					statementId: 'wrong-neighbour',
					integratedOptions: [],
				} as unknown as Statement,
				similarity: 0.86,
			},
			{
				statement: { statementId: 'true-twin', integratedOptions: [] } as unknown as Statement,
				similarity: 0.83,
			},
		]);
		spawnMock
			.mockResolvedValueOnce({ spawned: false, cannotSynthesize: true })
			.mockResolvedValueOnce({ spawned: true, clusterId: 'synth-with-twin' });

		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});

		expect(result.action).toBe('spawned');
		expect(result.clusterId).toBe('synth-with-twin');
		expect(spawnMock).toHaveBeenCalledTimes(2);
		expect(spawnMock.mock.calls[0][0].sibling.statementId).toBe('wrong-neighbour');
		expect(spawnMock.mock.calls[1][0].sibling.statementId).toBe('true-twin');
	});

	it('a deduped pairing moves on to the next candidate instead of re-queuing', async () => {
		// Bq-VQPMPiG7b, 2026-09-18: the sibling sat in a synth that was not among
		// the vector candidates, so it was offered, the spawn deduped, and the
		// option was re-queued until its attempts ran out — never themed.
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 'already-merged', integratedOptions: [] } as unknown as Statement,
				similarity: 0.86,
			},
			{
				statement: { statementId: 'free-twin', integratedOptions: [] } as unknown as Statement,
				similarity: 0.83,
			},
		]);
		spawnMock
			.mockResolvedValueOnce({ spawned: false, deduped: true })
			.mockResolvedValueOnce({ spawned: true, clusterId: 'synth-with-free-twin' });

		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'queueWorker',
			option,
			parent,
		});

		expect(result.action).toBe('spawned');
		expect(result.clusterId).toBe('synth-with-free-twin');
		expect(spawnMock.mock.calls[1][0].sibling.statementId).toBe('free-twin');
		expect(enqueueItemMock).not.toHaveBeenCalled();
	});

	it('when every pairing is deduped the option goes on to theming, never back to the queue', async () => {
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 'already-merged', integratedOptions: [] } as unknown as Statement,
				similarity: 0.86,
			},
		]);
		spawnMock.mockResolvedValue({ spawned: false, deduped: true });

		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'queueWorker',
			option,
			parent,
		});

		expect(result.reason).not.toBe('spawn-failed-requeued');
		expect(enqueueItemMock).not.toHaveBeenCalled();
		expect(ensureQueueRunMock).not.toHaveBeenCalled();
	});

	it('a real spawn failure outside the worker re-queues AND wakes a run', async () => {
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 'twin', integratedOptions: [] } as unknown as Statement,
				similarity: 0.86,
			},
		]);
		spawnMock.mockResolvedValue({ spawned: false });

		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});

		expect(result.reason).toBe('spawn-failed-requeued');
		expect(enqueueItemMock).toHaveBeenCalledWith(expect.objectContaining({ retry: true }));
		expect(ensureQueueRunMock).toHaveBeenCalledWith('q-1', 1, 'selective');
	});

	it('the queue worker re-queues a real failure without starting another run', async () => {
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 'twin', integratedOptions: [] } as unknown as Statement,
				similarity: 0.86,
			},
		]);
		spawnMock.mockResolvedValue({ spawned: false });

		await runSinglePipeline({
			optionId: option.statementId,
			source: 'queueWorker',
			option,
			parent,
		});

		expect(enqueueItemMock).toHaveBeenCalledWith(expect.objectContaining({ retry: true }));
		expect(ensureQueueRunMock).not.toHaveBeenCalled();
	});

	it('spawn attempts stop at the cap, and below-band candidates are never offered', async () => {
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 's1', integratedOptions: [] } as unknown as Statement,
				similarity: 0.9,
			},
			{
				statement: { statementId: 's2', integratedOptions: [] } as unknown as Statement,
				similarity: 0.85,
			},
			{
				statement: { statementId: 's3', integratedOptions: [] } as unknown as Statement,
				similarity: 0.82,
			},
			{
				statement: { statementId: 's4', integratedOptions: [] } as unknown as Statement,
				similarity: 0.81,
			},
			{
				statement: { statementId: 'below-band', integratedOptions: [] } as unknown as Statement,
				similarity: 0.7,
			},
		]);
		spawnMock.mockResolvedValue({ spawned: false, cannotSynthesize: true });

		await runSinglePipeline({ optionId: option.statementId, source: 'onCreate', option, parent });

		// Cap of 3 attempts, all from the spawn band, in ranking order.
		expect(spawnMock.mock.calls.filter((c) => c[0].mode === 'synth')).toHaveLength(3);
		expect(spawnMock.mock.calls.map((c) => c[0].sibling.statementId).slice(0, 3)).toEqual([
			's1',
			's2',
			's3',
		]);
	});

	it('spawns a SYNTH when LLM agrees (high cosine pair)', async () => {
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 'sibling-3', integratedOptions: [] } as unknown as Statement,
				similarity: 0.96,
			},
		]);
		spawnMock.mockResolvedValue({ spawned: true, clusterId: 'cluster-new' });
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('spawned');
		expect(result.clusterId).toBe('cluster-new');
		expect(result.llmCalled).toBe(true);
		// Spawn pass always tries 'synth' first; LLM agreed, so single call.
		expect(spawnMock).toHaveBeenCalledTimes(1);
		expect(spawnMock).toHaveBeenCalledWith(expect.objectContaining({ mode: 'synth' }));
	});

	it('spawns a SYNTH when LLM agrees on a paraphrase-territory pair (cosine 0.78)', async () => {
		// Real OpenAI text-embedding-3-small paraphrase cosines land ~0.78,
		// below the strict attachThreshold (0.85). The LLM judge — not cosine
		// — decides whether to spawn a synth in this band.
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 'paraphrase-sib', integratedOptions: [] } as unknown as Statement,
				similarity: 0.78,
			},
		]);
		spawnMock.mockResolvedValue({ spawned: true, clusterId: 'synth-from-paraphrases' });
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('spawned');
		expect(result.clusterId).toBe('synth-from-paraphrases');
		expect(spawnMock).toHaveBeenCalledTimes(1);
		expect(spawnMock).toHaveBeenCalledWith(expect.objectContaining({ mode: 'synth' }));
	});

	it('prefers existing SYNTH over a higher-cosine plain option (anti-fragmentation)', async () => {
		// Plain option ranks higher by raw cosine, but an existing synth is also
		// in the synth band. The pipeline must attach to the synth, not spawn
		// a competing one from the plain option.
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 'sibling-3', integratedOptions: [] } as unknown as Statement,
				similarity: 0.93,
			},
			{
				statement: {
					statementId: 'synth-9',
					integratedOptions: ['opt-x', 'opt-y'],
					derivedByPipeline: 'synthesis',
				} as unknown as Statement,
				similarity: 0.87,
			},
		]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('attached');
		expect(result.clusterId).toBe('synth-9');
		expect(spawnMock).not.toHaveBeenCalled();
		expect(attachMock).toHaveBeenCalled();
	});

	it('falls back to TOPIC CLUSTER when synth LLM refuses (cannotSynthesize)', async () => {
		// LLM judges directional conflict and refuses to synthesize. Instead of
		// queuing for review (old behavior), pipeline retries the spawn in
		// cluster mode (with bypassDebounce=true because the synth attempt
		// already consumed the debounce window for this pair).
		const option = makeOption();
		const parent = makeParentWithOptionPairThemes();
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 'sibling-3', integratedOptions: [] } as unknown as Statement,
				similarity: 0.96,
			},
		]);
		spawnMock
			.mockResolvedValueOnce({ spawned: false, cannotSynthesize: true })
			.mockResolvedValueOnce({ spawned: true, clusterId: 'topic-fallback' });
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('spawned');
		expect(result.clusterId).toBe('topic-fallback');
		expect(spawnMock).toHaveBeenCalledTimes(2);
		expect(spawnMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ mode: 'synth' }));
		expect(spawnMock).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({ mode: 'cluster', bypassDebounce: true }),
		);
		expect(reviewMock).not.toHaveBeenCalled();
	});

	it('re-queues rather than drops when both synth and cluster fallback fail', async () => {
		const option = makeOption();
		const parent = makeParentWithOptionPairThemes();
		// Cosine 0.80 is in the synth-attempt band (≥ synthLowerBound 0.78
		// and < attachThreshold 0.85), which is where the LLM is invited to
		// merge and the cluster fallback applies when it refuses.
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 'sibling-3', integratedOptions: [] } as unknown as Statement,
				similarity: 0.8,
			},
		]);
		spawnMock
			.mockResolvedValueOnce({ spawned: false, cannotSynthesize: true })
			.mockResolvedValueOnce({ spawned: false });
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('skipped');
		// A failed spawn is re-queued, never dropped. Dropping it cost a
		// ground-truth pair at cosine 0.898 on the benchmark, with no audit row
		// and no retry to show where it went.
		expect(result.reason).toBe('spawn-failed-requeued');
		expect(spawnMock).toHaveBeenCalledTimes(2);
	});

	it('refuses a synth attach carried by the cluster title alone', async () => {
		// The observed false-merge signature. A 6-member housing synth titled
		// "Require Affordable Apartments in Every New Residential Development"
		// swallowed three distinct housing ideas; a 4-member synth merged compost
		// collection with recycling pickup. In both, the cross-idea MEMBER cosines
		// were ≤0.836 — safely below attachThreshold — and the abstracted title
		// carried the attach over the line on its own.
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				// Title cosine clears attachThreshold...
				statement: {
					statementId: 'abstracted-synth',
					integratedOptions: ['m1', 'm2'],
					derivedByPipeline: 'synthesis',
				} as unknown as Statement,
				similarity: 0.88,
			},
		]);
		// ...but the members sit well below it. ORTHOGONAL_VEC gives cosine 0 to
		// the uniform option embedding, so Stage B's member evidence is far under
		// the gate.
		getBatchEmbeddingsMock.mockResolvedValue(
			new Map([
				['m1', ORTHOGONAL_VEC],
				['m2', ORTHOGONAL_VEC],
			]),
		);

		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});

		expect(attachMock).not.toHaveBeenCalled();
		expect(result.action).not.toBe('attached');
	});

	it('spawns a synth with the twin rather than filing the option into the theme holding it', async () => {
		// Pass precedence. A theme that already holds your twin will always look
		// cohesive to you, because your twin sits in its centroid — so if topic
		// attach runs first, the general claim wins using the specific claim's own
		// evidence. Measured: 17 of 23 topic attaches were justified by the
		// statement's own twin, and only 2 of 50 pairs ever merged.
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				// The twin: plain, near-duplicate, but already inside a theme.
				statement: { statementId: 'twin', integratedOptions: [] } as unknown as Statement,
				similarity: 0.9,
			},
			{
				statement: {
					statementId: 'theme-holding-twin',
					integratedOptions: ['twin', 'other-idea'],
					derivedByPipeline: 'topic-cluster',
				} as unknown as Statement,
				similarity: 0.62,
			},
		]);
		// Cohesive with the theme — so the topic attach WOULD fire if it ran first.
		getBatchEmbeddingsMock.mockResolvedValue(
			new Map([
				['twin', UNIFORM_VEC],
				['other-idea', UNIFORM_VEC],
			]),
		);
		spawnMock.mockResolvedValue({ spawned: true, clusterId: 'new-synth' });

		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});

		expect(result.action).toBe('spawned');
		expect(spawnMock).toHaveBeenCalledWith(expect.objectContaining({ mode: 'synth' }));
		expect(attachMock).not.toHaveBeenCalled();
	});

	it('a topic-band cosine hit goes to the FILING JUDGE, not to a direct attach', async () => {
		// The judge-free cosine attach was the residual misfile source on both
		// languages (2/7 English misfiles, 25/45 members of the Hebrew
		// mega-theme — Findings 16/17). With llmThemeAssignment on (the
		// default), cosine is candidacy only and the judge places the option.
		const option = makeOption();
		const parent = makeParent();
		// cosine 0.7 is between clusterThreshold (0.6) and attachThreshold (0.85)
		findSimilarMock.mockResolvedValue([
			{
				statement: {
					statementId: 'cluster-4',
					integratedOptions: ['opt-c', 'opt-d'],
					derivedByPipeline: 'topic-cluster',
				} as unknown as Statement,
				similarity: 0.7,
			},
		]);
		assignOptionThemeMock.mockResolvedValue({ themeId: 'cluster-4', reason: 'judged' });
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('attached');
		expect(result.clusterId).toBe('cluster-4');
		expect(result.llmCalled).toBe(true);
		expect(assignOptionThemeMock).toHaveBeenCalled();
		// The unjudged path must NOT fire: attachOptionToCluster is Pass 1/3
		// plumbing, and Pass 3 is disabled under the judge.
		expect(attachMock).not.toHaveBeenCalled();
		expect(spawnMock).not.toHaveBeenCalled();
	});

	it('with the judge OFF, the cosine topic attach still works (legacy mode)', async () => {
		const option = makeOption();
		const parent = { ...makeParent() } as Statement;
		(parent as unknown as { statementSettings: unknown }).statementSettings = {
			synthesis: { enabled: true, llmThemeAssignment: false },
		};
		findSimilarMock.mockResolvedValue([
			{
				statement: {
					statementId: 'cluster-4',
					integratedOptions: ['opt-c', 'opt-d'],
					derivedByPipeline: 'topic-cluster',
				} as unknown as Statement,
				similarity: 0.7,
			},
		]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('attached');
		expect(result.clusterId).toBe('cluster-4');
		expect(result.llmCalled).toBe(false);
		expect(attachMock).toHaveBeenCalled();
	});

	it('attaches transitively when a candidate plain option is a member of an existing synth (cosine via member)', async () => {
		// Regression for the duplicate-synth bug seen on -x06X-Ew36qS:
		// Synth title cosine to a new paraphrase often drops well below 0.85
		// (LLM-merged titles abstract the proposal), but the original member
		// option's cosine to the new paraphrase stays high. Without
		// transitive evidence, the new paraphrase would spawn yet another
		// synth sharing the member with the existing one.
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: {
					statementId: 'member-paraphrase',
					integratedOptions: [],
				} as unknown as Statement,
				similarity: 0.86,
			},
			{
				statement: {
					statementId: 'existing-synth',
					integratedOptions: ['member-paraphrase', 'founding-paraphrase'],
					derivedByPipeline: 'synthesis',
				} as unknown as Statement,
				similarity: 0.65,
			},
		]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('attached');
		expect(result.clusterId).toBe('existing-synth');
		expect(result.reason).toContain('via member');
		expect(attachMock).toHaveBeenCalledWith(
			expect.objectContaining({
				cluster: expect.objectContaining({ statementId: 'existing-synth' }),
			}),
		);
		expect(spawnMock).not.toHaveBeenCalled();
	});

	it('does NOT spawn from a plain option already in a candidate cluster', async () => {
		// Even if no attach pass fires (e.g. all best-evidence below attach
		// threshold), we must not spawn a new synth using a sibling that's
		// already part of an existing cluster — that would just create a
		// duplicate cluster sharing the member.
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				// Sub-attachThreshold plain option, but it's a member of the synth below.
				statement: { statementId: 'shared-member', integratedOptions: [] } as unknown as Statement,
				similarity: 0.74,
			},
			{
				statement: {
					statementId: 'existing-synth-low-cosine',
					integratedOptions: ['shared-member', 'other-member'],
					derivedByPipeline: 'synthesis',
				} as unknown as Statement,
				similarity: 0.5,
			},
		]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		// No attach (synth best-evidence = 0.74 via shared-member, still
		// below default attachThreshold 0.85). No spawn either, because
		// shared-member is excluded from spawn candidacy.
		expect(result.action).toBe('review-queued');
		expect(spawnMock).not.toHaveBeenCalled();
		expect(attachMock).not.toHaveBeenCalled();
	});

	it('does NOT attach a sub-attachThreshold match to a synth, and spawns from plain option behind it', async () => {
		// Regression: a partly-resembled option at cosine 0.71 must not be
		// absorbed into the existing synth (synth attach requires
		// attachThreshold 0.85). With the band router, cosines in
		// [clusterThreshold, synthLowerBound) route directly to a topic-cluster
		// spawn — skipping the wasted synth attempt that the synth-judge
		// prompt would not refuse for non-conflicting distinct ideas.
		const option = makeOption();
		const parent = makeParentWithOptionPairThemes();
		findSimilarMock.mockResolvedValue([
			{
				statement: {
					statementId: 'existing-synth',
					integratedOptions: ['opt-x', 'opt-y'],
					derivedByPipeline: 'synthesis',
				} as unknown as Statement,
				similarity: 0.71,
			},
			{
				statement: { statementId: 'sibling-plain', integratedOptions: [] } as unknown as Statement,
				similarity: 0.7,
			},
		]);
		spawnMock.mockResolvedValueOnce({ spawned: true, clusterId: 'new-topic-cluster' });
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('spawned');
		expect(result.clusterId).toBe('new-topic-cluster');
		expect(attachMock).not.toHaveBeenCalled();
		expect(spawnMock).toHaveBeenCalledTimes(1);
		expect(spawnMock).toHaveBeenCalledWith(
			expect.objectContaining({
				mode: 'cluster',
				sibling: expect.objectContaining({ statementId: 'sibling-plain' }),
			}),
		);
	});

	it('asks the theme judge for an option cosine could not place, before queueing it', async () => {
		// Turning off theme-spawn-from-option-pairs removed the path that used to
		// place an option with no twin yet, and `review-queued` jumped from 7 to 42
		// in one run — a queue nothing drains. The judge gets the option first.
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([
			{
				statement: {
					statementId: 'some-theme',
					integratedOptions: ['m1', 'm2'],
					derivedByPipeline: 'topic-cluster',
				} as unknown as Statement,
				similarity: 0.65,
			},
		]);
		// Members orthogonal to the option, so the cosine cohesion gate refuses.
		getBatchEmbeddingsMock.mockResolvedValue(
			new Map([
				['m1', ORTHOGONAL_VEC],
				['m2', ORTHOGONAL_VEC],
			]),
		);
		assignOptionThemeMock.mockResolvedValue({ themeId: 'some-theme', reason: 'judged' });

		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});

		expect(assignOptionThemeMock).toHaveBeenCalled();
		expect(result.action).toBe('attached');
		expect(result.clusterId).toBe('some-theme');
		expect(reviewMock).not.toHaveBeenCalled();
	});

	it('queues for review in the gray band (between reviewLowerBound and clusterThreshold)', async () => {
		const option = makeOption();
		const parent = makeParent();
		// cosine 0.55 is between reviewLowerBound (0.5) and clusterThreshold (0.6)
		findSimilarMock.mockResolvedValue([
			{
				statement: { statementId: 'sibling-3', integratedOptions: [] } as unknown as Statement,
				similarity: 0.55,
			},
		]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('review-queued');
		expect(result.llmCalled).toBe(false);
		expect(reviewMock).toHaveBeenCalled();
		expect(spawnMock).not.toHaveBeenCalled();
	});

	it('seeds singleton when no neighbors above reviewLowerBound', async () => {
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('seeded-singleton');
		expect(result.llmCalled).toBe(false);
		// The judge is still asked (and said no themes), so the option stays unthemed.
		expect(assignOptionThemeMock).toHaveBeenCalledTimes(1);
	});

	it('files a no-neighbour option under an existing theme when the judge picks one', async () => {
		const option = makeOption();
		const parent = makeParent();
		findSimilarMock.mockResolvedValue([]);
		assignOptionThemeMock.mockResolvedValue({ themeId: 'theme-9', reason: 'judged' });
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('attached');
		expect(result.clusterId).toBe('theme-9');
		expect(result.llmCalled).toBe(true);
		expect(spawnMock).not.toHaveBeenCalled();
	});

	it('does not ask the theme judge for a no-neighbour option when llmThemeAssignment is off', async () => {
		const option = makeOption();
		const parent = { ...makeParent() } as Statement;
		(parent as unknown as { statementSettings: unknown }).statementSettings = {
			synthesis: { enabled: true, llmThemeAssignment: false },
		};
		findSimilarMock.mockResolvedValue([]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('seeded-singleton');
		expect(assignOptionThemeMock).not.toHaveBeenCalled();
	});

	it('skips an option that is already in a cluster', async () => {
		const option = makeOption({ integratedOptions: ['some-cluster'] } as never);
		const parent = makeParent();
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(result.action).toBe('skipped');
		expect(result.reason).toBe('already-clustered');
		expect(ensureEmbeddingMock).not.toHaveBeenCalled();
	});

	it('skips a cluster container (isCluster) so a just-created empty cluster is never merged away', async () => {
		// A manual cluster is a StatementType.option with isCluster:true and an
		// empty integratedOptions — it must never be processed as a member option,
		// otherwise the pipeline embeds it and attaches/merges it into a similar
		// cluster, deleting the cluster the admin just added (~1s later).
		const clusterOption = makeOption({
			statementId: 'cluster-empty',
			isCluster: true,
			titleLockedByCreator: true,
			integratedOptions: [],
		} as never);
		const parent = makeParent();
		const result = await runSinglePipeline({
			optionId: clusterOption.statementId,
			source: 'onCreate',
			option: clusterOption,
			parent,
		});
		expect(result.action).toBe('skipped');
		expect(result.reason).toBe('is-cluster');
		expect(ensureEmbeddingMock).not.toHaveBeenCalled();
		expect(findSimilarMock).not.toHaveBeenCalled();
		expect(attachMock).not.toHaveBeenCalled();
		expect(spawnMock).not.toHaveBeenCalled();
	});

	it('uses MC defaults when no settings block is present and parent is MC', async () => {
		const option = makeOption();
		const parent = makeParent({
			statementSettings: undefined,
			questionSettings: { questionType: 'mass-consensus' },
		} as never);
		findSimilarMock.mockResolvedValue([]);
		const result = await runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent,
		});
		expect(MC_DEFAULT_SYNTHESIS_SETTINGS.enabled).toBe(true);
		expect(result.action).toBe('seeded-singleton');
	});
});

describe('runSinglePipeline Pass 2: the equivalence judge decides, the writer writes', () => {
	const candidates = (ids: string[]) =>
		ids.map((id, i) => ({
			statement: { statementId: id, integratedOptions: [] } as unknown as Statement,
			similarity: 0.9 - i * 0.03,
		}));
	const run = () => {
		const option = makeOption();

		return runSinglePipeline({
			optionId: option.statementId,
			source: 'onCreate',
			option,
			parent: makeParent(),
		});
	};
	const verdictFor = (byId: Record<string, string>) =>
		semanticJudgeMock.mockImplementation(async (pairs: Array<{ pairId: string }>) =>
			pairs.map((p) => ({
				pairId: p.pairId,
				verdict: byId[p.pairId.split('|')[1]] ?? 'different',
			})),
		);

	it('judge says related: the writer is not called and the next candidate is tried', async () => {
		findSimilarMock.mockResolvedValue(candidates(['s1', 's2']));
		verdictFor({ s1: 'related', s2: 'same' });
		spawnMock.mockResolvedValue({ spawned: true, clusterId: 'c-2' });

		const result = await run();

		expect(spawnMock).toHaveBeenCalledTimes(1);
		expect(spawnMock.mock.calls[0][0].sibling.statementId).toBe('s2');
		expect(result.action).toBe('spawned');
		expect(recordEventMock).toHaveBeenCalledWith(
			expect.objectContaining({ action: 'spawn-refused', optionId: 'opt-1' }),
		);
	});

	it('judge says same but the writer refuses: nothing written, next candidate tried', async () => {
		findSimilarMock.mockResolvedValue(candidates(['s1', 's2']));
		verdictFor({ s1: 'same', s2: 'same' });
		spawnMock
			.mockResolvedValueOnce({ spawned: false, cannotSynthesize: true })
			.mockResolvedValueOnce({ spawned: false, cannotSynthesize: true });

		const result = await run();

		expect(spawnMock).toHaveBeenCalledTimes(2);
		expect(result.action).not.toBe('spawned');
		expect(enqueueItemMock).not.toHaveBeenCalled();
	});

	it('judge says same and the writer accepts: the cluster is written as before', async () => {
		findSimilarMock.mockResolvedValue(candidates(['s1']));
		verdictFor({ s1: 'same' });
		spawnMock.mockResolvedValue({ spawned: true, clusterId: 'cluster-new' });

		const result = await run();

		expect(result.action).toBe('spawned');
		expect(result.clusterId).toBe('cluster-new');
	});

	it('judge throws: no cluster, and no re-queue through deferFailedSpawn', async () => {
		findSimilarMock.mockResolvedValue(candidates(['s1']));
		semanticJudgeMock.mockRejectedValue(new Error('judge down'));

		const result = await run();

		expect(spawnMock).not.toHaveBeenCalled();
		expect(result.reason).not.toBe('spawn-failed-requeued');
		expect(enqueueItemMock).not.toHaveBeenCalled();
	});

	it('three candidates all refused by the judge: the writer is never called', async () => {
		findSimilarMock.mockResolvedValue(candidates(['s1', 's2', 's3']));
		verdictFor({ s1: 'opposite', s2: 'related', s3: 'different' });

		await run();

		expect(spawnMock).not.toHaveBeenCalled();
		expect(recordEventMock.mock.calls.filter((c) => c[0].action === 'spawn-refused')).toHaveLength(
			3,
		);
	});
});
