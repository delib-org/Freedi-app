import type { Statement } from '@freedi/shared-types';

/**
 * spawnClusterFromPair with a FAILING writer must write no cluster document and
 * return the bare `{ spawned: false }` shape that runSinglePipeline routes to
 * deferFailedSpawn (re-queue). It must be distinguishable from a refusal
 * (cannotSynthesize), a debounce and a dedup.
 */

jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('firebase-admin/firestore', () => {
	const query: Record<string, unknown> = {};
	query.where = () => query;
	query.get = async () => ({ empty: true, docs: [], size: 0 });

	return { getFirestore: jest.fn(() => ({ collection: () => query })) };
});

const generateProposalMock = jest.fn();
jest.mock('../../../services/integration-ai-service', () => ({
	generateSynthesizedProposal: (...args: unknown[]) => generateProposalMock(...args),
	generateTopicLabel: jest.fn(),
}));
jest.mock('../../../services/claim-registry-service', () => ({
	claimFieldsForSpawn: jest.fn(() => ({})),
	generateClaim: jest.fn(),
}));
jest.mock('../../liveSynth/auditLog', () => ({ recordLiveSynthEvent: jest.fn() }));
jest.mock('../../liveSynth/clusterRecompute', () => ({ enqueueClusterRecompute: jest.fn() }));
jest.mock('../debounce', () => ({
	checkAndUpdateSpawnDebounce: jest.fn(async () => true),
	markSpawnedNow: jest.fn(),
	spawnDebounceKey: jest.fn(() => 'k'),
}));
const commitMock = jest.fn();
jest.mock('../spawnClaims', () => ({
	commitSpawnWithClaims: (...args: unknown[]) => commitMock(...args),
}));

import { spawnClusterFromPair } from '../clusterOps';

const mk = (id: string): Statement =>
	({
		statementId: id,
		statement: `text ${id}`,
		parentId: 'q-1',
		topParentId: 'q-1',
		statementType: 'option',
	}) as unknown as Statement;

const parent = { statementId: 'q-1', statement: 'Q?', parents: [] } as unknown as Statement;

const input = {
	option: mk('o'),
	sibling: mk('s'),
	similarity: 0.9,
	parentStatement: parent,
	triggerSource: 'test',
};

beforeEach(() => jest.clearAllMocks());

describe('spawnClusterFromPair when the writer call fails', () => {
	it('writes no cluster and returns a bare { spawned: false }', async () => {
		generateProposalMock.mockResolvedValue({ cannotSynthesize: false, failed: true, reason: 'x' });

		const result = await spawnClusterFromPair(input);

		expect(result).toEqual({ spawned: false });
		expect(commitMock).not.toHaveBeenCalled();
	});

	it('a writer refusal is still reported as cannotSynthesize', async () => {
		generateProposalMock.mockResolvedValue({ cannotSynthesize: true, reason: 'distinct' });

		const result = await spawnClusterFromPair(input);

		expect(result).toEqual({ spawned: false, cannotSynthesize: true });
		expect(commitMock).not.toHaveBeenCalled();
	});

	it('a real answer still writes the cluster', async () => {
		generateProposalMock.mockResolvedValue({
			cannotSynthesize: false,
			title: 'T',
			description: '',
			paragraphs: [],
		});
		commitMock.mockResolvedValue({ committed: true });

		await spawnClusterFromPair(input);

		expect(commitMock).toHaveBeenCalledTimes(1);
	});
});
