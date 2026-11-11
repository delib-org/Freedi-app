import type { Statement } from '@freedi/shared-types';

/**
 * maybeRegenerateSynthTitle: a FAILED writer call must leave the group's text
 * and `lastTitleRegeneratedMembers` untouched (so the next recompute retries).
 */

jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const updateMock = jest.fn(async (_data: Record<string, unknown>) => undefined);
const members: Record<string, Statement> = {
	m1: { statementId: 'm1', statement: 'one', parentId: 'q' } as unknown as Statement,
	m2: { statementId: 'm2', statement: 'two', parentId: 'q' } as unknown as Statement,
	q: { statementId: 'q', statement: 'Question?' } as unknown as Statement,
};

const DELETE_SENTINEL = { __delete: true };
jest.mock('firebase-admin/firestore', () => ({
	FieldValue: { delete: () => DELETE_SENTINEL },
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
const recordEventMock = jest.fn(async () => 'event-id');
jest.mock('../auditLog', () => ({
	recordLiveSynthEvent: (...a: unknown[]) => recordEventMock(...(a as [])),
}));

const generateProposalMock = jest.fn();
jest.mock('../../../services/integration-ai-service', () => ({
	generateSynthesizedProposal: (...args: unknown[]) => generateProposalMock(...args),
	mapStatementToWithEvaluation: (s: Statement) => s,
}));

import { maybeRegenerateSynthTitle } from '../regenerateSynthTitle';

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

describe('maybeRegenerateSynthTitle when the writer refuses (cannotSynthesize)', () => {
	const refusal = {
		cannotSynthesize: true,
		reason: 'members now pull in opposite directions',
		splitProposal: [['m1'], ['m2']],
	};

	it('keeps the text, sets the synthesisSuspect flag and writes the audit event', async () => {
		generateProposalMock.mockResolvedValue(refusal);

		const changed = await maybeRegenerateSynthTitle(makeCluster(), 'c1');

		expect(changed).toBe(false);
		expect(updateMock).toHaveBeenCalledTimes(1);
		const written = updateMock.mock.calls[0][0];
		expect(written).not.toHaveProperty('statement');
		expect(written).not.toHaveProperty('lastTitleRegeneratedMembers');
		expect(written.synthesisSuspect).toMatchObject({
			reason: refusal.reason,
			memberCount: 2,
			splitProposal: [{ ids: ['m1'] }, { ids: ['m2'] }],
		});
		expect(typeof (written.synthesisSuspect as { at: number }).at).toBe('number');
		expect(recordEventMock).toHaveBeenCalledWith(
			expect.objectContaining({ action: 'regen-refused', clusterId: 'c1' }),
		);
	});

	it('a later successful regeneration clears the flag', async () => {
		generateProposalMock.mockResolvedValue({
			cannotSynthesize: false,
			title: 'Fresh text',
			description: '',
			paragraphs: [],
		});
		const flagged = makeCluster({
			synthesisSuspect: { at: 1, reason: 'x', memberCount: 2 },
		} as Partial<Statement>);

		await maybeRegenerateSynthTitle(flagged, 'c1');

		expect(updateMock).toHaveBeenCalledWith(
			expect.objectContaining({ statement: 'Fresh text', synthesisSuspect: DELETE_SENTINEL }),
		);
	});

	it('does not touch the flag when the group was never flagged', async () => {
		generateProposalMock.mockResolvedValue({
			cannotSynthesize: false,
			title: 'Fresh text',
			description: '',
			paragraphs: [],
		});

		await maybeRegenerateSynthTitle(makeCluster(), 'c1');

		expect(updateMock.mock.calls[0][0]).not.toHaveProperty('synthesisSuspect');
	});
});
