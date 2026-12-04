import type { Statement } from '@freedi/shared-types';

/**
 * confirmMergeWithLlm is the writer gate of the reJudge merge. A FAILED writer
 * call is not agreement: it must return false.
 */

const docs: Record<string, Statement> = {
	a1: { statementId: 'a1', statement: 'alpha' } as unknown as Statement,
	b1: { statementId: 'b1', statement: 'beta' } as unknown as Statement,
};

jest.mock('firebase-admin/firestore', () => ({
	getFirestore: jest.fn(() => ({
		collection: () => ({
			doc: (id: string) => ({
				get: async () => ({ exists: id in docs, data: () => docs[id] }),
			}),
		}),
	})),
}));
jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('../../services/embedding-cache-service', () => ({
	embeddingCache: { getBatchEmbeddings: jest.fn() },
}));
jest.mock('../pipeline/consolidateThemes', () => ({ consolidateThemes: jest.fn() }));
jest.mock('../pipeline/splitThemes', () => ({ splitOversizedThemes: jest.fn() }));
jest.mock('../pipeline/hideEmptyThemes', () => ({ hideEmptyThemesSafely: jest.fn() }));
jest.mock('../pipeline/fileUnthemed', () => ({ fileUnthemedAtoms: jest.fn() }));
jest.mock('../../services/verdict-cache-service', () => ({
	judgeSemanticEquivalenceCachedDetailed: jest.fn(),
}));
jest.mock('../liveSynth/auditLog', () => ({ recordLiveSynthEvent: jest.fn() }));
jest.mock('../liveSynth/clusterRecompute', () => ({ enqueueClusterRecompute: jest.fn() }));
jest.mock('../queue/enqueue', () => ({ enqueueItem: jest.fn(), ensureQueueRun: jest.fn() }));
jest.mock('../pipeline/loadSynthesisSettings', () => ({
	loadSynthesisSettingsFromStatement: jest.fn(() => ({})),
}));

const generateProposalMock = jest.fn();
jest.mock('../../services/integration-ai-service', () => ({
	generateSynthesizedProposal: (...args: unknown[]) => generateProposalMock(...args),
}));

import { confirmMergeWithLlm, type CandidateSynth } from '../scheduled/fn_synthesisReJudge';

const synth = (id: string, member: string): CandidateSynth => ({
	doc: { statementId: id, statement: id, parentId: 'q' } as unknown as Statement,
	members: [member],
});

beforeEach(() => jest.clearAllMocks());

describe('confirmMergeWithLlm', () => {
	it('returns false when the writer call failed', async () => {
		generateProposalMock.mockResolvedValue({ cannotSynthesize: false, failed: true, reason: 'x' });

		await expect(confirmMergeWithLlm(synth('s1', 'a1'), synth('s2', 'b1'), 'Q?')).resolves.toBe(
			false,
		);
	});

	it('returns false when the writer refuses', async () => {
		generateProposalMock.mockResolvedValue({ cannotSynthesize: true, reason: 'distinct' });

		await expect(confirmMergeWithLlm(synth('s1', 'a1'), synth('s2', 'b1'), 'Q?')).resolves.toBe(
			false,
		);
	});

	it('returns true only when the writer actually wrote a synthesis', async () => {
		generateProposalMock.mockResolvedValue({
			cannotSynthesize: false,
			title: 'T',
			description: '',
			paragraphs: [],
		});

		await expect(confirmMergeWithLlm(synth('s1', 'a1'), synth('s2', 'b1'), 'Q?')).resolves.toBe(
			true,
		);
	});
});
