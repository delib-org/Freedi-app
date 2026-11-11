import type { Statement } from '@freedi/shared-types';

/**
 * maybeRegenerateSynthTitle: a FAILED writer call must leave the group's text
 * and `lastTitleRegeneratedMembers` untouched (so the next recompute retries).
 */

jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const updateMock = jest.fn(async () => undefined);
const members: Record<string, Statement> = {
	m1: { statementId: 'm1', statement: 'one', parentId: 'q' } as unknown as Statement,
	m2: { statementId: 'm2', statement: 'two', parentId: 'q' } as unknown as Statement,
	q: { statementId: 'q', statement: 'Question?' } as unknown as Statement,
};

jest.mock('firebase-admin/firestore', () => ({
	getFirestore: () => ({
		collection: () => ({
			doc: (id: string) => ({
				id,
				get: async () => ({ exists: id in members, data: () => members[id] }),
				update: updateMock,
			}),
		}),
		getAll: async (...refs: Array<{ id: string }>) =>
			refs.map((r) => ({ exists: r.id in members, data: () => members[r.id] })),
	}),
}));

jest.mock('../../../fn_polarizationIndex', () => ({ updateUserDemographicEvaluation: jest.fn() }));
jest.mock('../../../condensation/aggregation', () => ({
	computeClusterEvaluationFromRawEvals: jest.fn(),
	clusterVoteSourceIds: jest.fn(),
	fetchEvaluationsForIds: jest.fn(),
	recomputeClusterEvaluation: jest.fn(),
}));
jest.mock('../../../condensation/clusterTreeLoader', () => ({ loadClusterTree: jest.fn() }));
jest.mock('../../../services/embedding-cache-service', () => ({
	embeddingCache: { getBatchEmbeddings: jest.fn() },
}));
jest.mock('../../../services/embedding-service', () => ({
	embeddingService: { generateEmbedding: jest.fn() },
}));
jest.mock('../../consolidation/claimMutation', () => ({ applyClaimTextChange: jest.fn() }));
jest.mock('../auditLog', () => ({ recordLiveSynthEvent: jest.fn(async () => undefined) }));

const generateProposalMock = jest.fn();
jest.mock('../../../services/integration-ai-service', () => ({
	generateSynthesizedProposal: (...args: unknown[]) => generateProposalMock(...args),
	mapStatementToWithEvaluation: (s: Statement) => s,
}));

import { maybeRegenerateSynthTitle } from '../clusterRecompute';

function makeCluster(overrides: Partial<Statement> = {}): Statement {
	return {
		statementId: 'c1',
		statement: 'Current synthesis text',
		parentId: 'q',
		derivedByPipeline: 'synthesis',
		integratedOptions: ['m1', 'm2'],
		lastTitleRegeneratedMembers: 1,
		...overrides,
	} as unknown as Statement;
}

beforeEach(() => jest.clearAllMocks());

describe('maybeRegenerateSynthTitle with a failing writer', () => {
	it('leaves statement and lastTitleRegeneratedMembers unchanged', async () => {
		generateProposalMock.mockResolvedValue({ cannotSynthesize: false, failed: true, reason: 'x' });

		const changed = await maybeRegenerateSynthTitle(makeCluster(), 'c1');

		expect(changed).toBe(false);
		expect(updateMock).not.toHaveBeenCalled();
	});

	it('a successful regeneration still rewrites the text and stamps the member count', async () => {
		generateProposalMock.mockResolvedValue({
			cannotSynthesize: false,
			title: 'New text',
			description: '',
			paragraphs: [],
		});

		await maybeRegenerateSynthTitle(makeCluster(), 'c1');

		expect(updateMock).toHaveBeenCalledWith(
			expect.objectContaining({ statement: 'New text', lastTitleRegeneratedMembers: 2 }),
		);
	});
});
