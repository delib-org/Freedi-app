/**
 * globalCluster: a FAILED synthesis-writer call creates nothing for that group
 * and is reported in the response (writerFailedGroups), not just logged.
 */

class MockHttpsError extends Error {
	code: string;
	constructor(code: string, message: string) {
		super(message);
		this.code = code;
	}
}

jest.mock('firebase-functions/v2/https', () => ({
	onCall: (_opts: unknown, handler: unknown) => handler,
	HttpsError: MockHttpsError,
}));
jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const optionDocs = ['a', 'b'].map((id) => ({
	data: () => ({
		statementId: id,
		statement: `option ${id}`,
		statementType: 'option',
		parentId: 'q1',
		evaluation: { numberOfEvaluators: 3 },
	}),
}));
jest.mock('firebase-admin/firestore', () => {
	const query: Record<string, unknown> = {};
	query.where = () => query;
	query.get = async () => ({ docs: optionDocs });

	return {
		getFirestore: () => ({
			collection: () => ({
				...query,
				doc: () => ({ get: async () => ({ exists: false }) }),
			}),
		}),
	};
});
jest.mock('p-limit', () => () => (fn: () => unknown) => fn());
jest.mock('../assertSynthesisAdmin', () => ({
	assertSynthesisAdmin: jest.fn(async () => ({ statementId: 'q1', statement: 'Q?' })),
}));
jest.mock('../../pipeline/loadSynthesisSettings', () => ({
	loadSynthesisSettings: jest.fn(async () => ({
		minEvaluators: 0,
		attachThreshold: 0.5,
		clusterThreshold: 0.5,
	})),
}));
jest.mock('../../derivedDocs', () => ({
	dissolveQuestionSynthesis: jest.fn(async () => ({
		clustersReversed: 0,
		docsArchived: 0,
		membersRestored: 0,
		evaluationsDeleted: 0,
	})),
}));
jest.mock('../../bulkCluster', () => ({
	cosineSimilarity: jest.fn(() => 1),
	meanVector: jest.fn((vs: number[][]) => vs[0]),
}));
jest.mock('../../completeLinkage', () => ({
	refineComponent: jest.fn(async (c: { memberIds: string[] }) => ({
		cliques: [c.memberIds],
		newVerdicts: [],
	})),
}));
jest.mock('../../../services/verdict-cache-service', () => ({
	judgeSemanticEquivalenceCached: jest.fn(),
}));
jest.mock('../../../services/embedding-cache-service', () => ({
	embeddingCache: {
		getBatchEmbeddings: jest.fn(async (ids: string[]) => new Map(ids.map((id) => [id, [1, 0]]))),
	},
}));
const generateProposalMock = jest.fn();
jest.mock('../../../services/integration-ai-service', () => ({
	generateTopicLabel: jest.fn(),
	generateSynthesizedProposal: (...args: unknown[]) => generateProposalMock(...args),
}));
const performIntegrationMock = jest.fn();
jest.mock('../../../integrate/performIntegration', () => ({
	performIntegration: (...args: unknown[]) => performIntegrationMock(...args),
}));
jest.mock('../../../condensation/aggregation', () => ({ recomputeClusterEvaluation: jest.fn() }));

import { globalCluster } from '../fn_globalCluster';

type Handler = (request: {
	auth?: { uid: string };
	data: { questionId: string };
}) => Promise<{ synthsCreated: number; writerFailedGroups: unknown[] }>;

const run = () =>
	(globalCluster as unknown as Handler)({ auth: { uid: 'admin1' }, data: { questionId: 'q1' } });

beforeEach(() => jest.clearAllMocks());

describe('globalCluster when the synthesis writer fails', () => {
	it('creates nothing for the group and reports it in writerFailedGroups', async () => {
		generateProposalMock.mockResolvedValue({ cannotSynthesize: false, failed: true, reason: 'x' });

		const response = await run();

		expect(performIntegrationMock).not.toHaveBeenCalled();
		expect(response.synthsCreated).toBe(0);
		expect(response.writerFailedGroups).toEqual([{ memberIds: ['a', 'b'], reason: 'x' }]);
	});

	it('reports an empty list when the writer succeeds', async () => {
		generateProposalMock.mockResolvedValue({
			cannotSynthesize: false,
			title: 'T',
			description: '',
			paragraphs: [],
		});
		performIntegrationMock.mockResolvedValue({ newStatementId: 'new1' });

		const response = await run();

		expect(response.synthsCreated).toBe(1);
		expect(response.writerFailedGroups).toEqual([]);
	});
});
