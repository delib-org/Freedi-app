const mockSet = jest.fn().mockResolvedValue(undefined);
const mockGenerateAndSaveSummary = jest.fn();
const mockStatementUpdate = jest.fn().mockResolvedValue(undefined);
const mockSelectedSources = jest.fn();

jest.mock('../../db', () => ({
	db: {
		runTransaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
			fn({
				get: async () => ({ data: () => ({}) }),
				set: jest.fn(),
			}),
		),
	},
}));
jest.mock('../../fn_summarizeDiscussion', () => ({
	generateAndSaveSummary: (...args: unknown[]) => mockGenerateAndSaveSummary(...args),
}));
const mockGenerateDraft = jest.fn();
const mockResolvePopulation = jest.fn();
const mockLogError = jest.fn();
jest.mock('../../organizations/studio/draftWriter', () => ({
	generateDraft: (...args: unknown[]) => mockGenerateDraft(...args),
}));
jest.mock('../../evaluation/resolveQuestionPopulation', () => ({
	resolveLoadedQuestionPopulation: (...args: unknown[]) => mockResolvePopulation(...args),
}));
jest.mock('../../utils/errorHandling', () => ({
	logError: (...args: unknown[]) => mockLogError(...args),
}));
jest.mock('../policy', () => ({
	POLICY: { leaseMs: 1000 },
	reserveGeneration: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../records', () => ({
	AGREEMENT_MODEL: 'm',
	assertProcessOpen: jest.fn().mockResolvedValue(undefined),
	automaticReady: jest.fn(),
	children: jest.fn().mockResolvedValue([]),
	persistAgreement: jest.fn(),
	selectedSources: (...args: unknown[]) => mockSelectedSources(...args),
	sha: jest.fn(),
	sourcesHash: jest.fn().mockReturnValue('hash-1'),
	statements: {
		doc: jest.fn().mockReturnValue({
			update: (...a: unknown[]) => mockStatementUpdate(...a),
			get: async () => ({ exists: false, data: () => undefined }),
		}),
	},
	workflows: {
		doc: jest.fn().mockReturnValue({
			set: (...args: unknown[]) => mockSet(...args),
			get: async () => ({ data: () => ({ enabledBy: 'admin-1' }) }),
			collection: jest.fn().mockReturnValue({
				doc: jest.fn().mockReturnValue({ set: jest.fn().mockResolvedValue(undefined) }),
			}),
		}),
	},
}));

import { generate } from '../generation';

describe('deliberation generate(summary)', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockSelectedSources.mockReturnValue([{ statementId: 's1', statement: 'A' }]);
	});

	it('writes the question summary through the shared summarizer, selected options only', async () => {
		mockGenerateAndSaveSummary.mockResolvedValue({ summary: 'S', generatedAt: 123 });
		const question = { statementId: 'q1', statement: 'Q', creatorId: 'c1' };

		await generate(question as never, 'summary', false, 'admin-1');

		expect(mockGenerateAndSaveSummary).toHaveBeenCalledWith(question, 'q1', 'admin-1', {
			includeDivided: false,
			operation: 'deliberation.generateSummary',
		});
		expect(mockSet).toHaveBeenCalledWith(
			{ summaryAt: 123, summaryHash: 'hash-1' },
			{ merge: true },
		);
	});

	it('keeps the admin chosen style (divided options) on automatic refreshes', async () => {
		mockGenerateAndSaveSummary.mockResolvedValue({ summary: 'S', generatedAt: 5 });
		const question = { statementId: 'q1', statement: 'Q', summaryIncludesDivided: true };

		await generate(question as never, 'summary', true);

		expect(mockGenerateAndSaveSummary).toHaveBeenCalledWith(
			question,
			'q1',
			'admin-1',
			expect.objectContaining({ includeDivided: true }),
		);
	});

	it('clears the question summary when no proposal passes the cutoff any more', async () => {
		mockSelectedSources.mockReturnValue([]);
		const question = { statementId: 'q1', statement: 'Q', summary: 'old' };

		const result = await generate(question as never, 'summary', true);

		expect(result).toBe('');
		expect(mockGenerateAndSaveSummary).not.toHaveBeenCalled();
		expect(mockStatementUpdate).toHaveBeenCalledWith({
			summary: '',
			summaryGeneratedAt: 0,
			summaryIncludesDivided: false,
		});
		expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ summaryHash: 'hash-1' }), {
			merge: true,
		});
	});
});

describe('deliberation generate(agreement)', () => {
	const question = { statementId: 'q1', statement: 'Q', creatorId: 'c1', topParentId: 'top-1' };
	const draft = { title: 'T', sections: [], openGaps: [] };
	const savedKey = process.env.OPENAI_API_KEY;

	beforeEach(() => {
		jest.clearAllMocks();
		process.env.OPENAI_API_KEY = 'test-key';
		mockGenerateDraft.mockResolvedValue(draft);
		mockSelectedSources.mockReturnValue([
			{
				statementId: 's1',
				statement: 'A',
				consensus: 0.33,
				evaluation: { numberOfEvaluators: 5, averageEvaluation: 1 },
			},
		]);
	});

	afterAll(() => {
		if (savedKey === undefined) delete process.env.OPENAI_API_KEY;
		else process.env.OPENAI_API_KEY = savedKey;
	});

	it('hands the draft writer the declared group size and each average rating', async () => {
		mockResolvePopulation.mockResolvedValue(5);

		await generate(question as never, 'agreement', false, 'admin-1');

		expect(mockResolvePopulation).toHaveBeenCalledWith(expect.anything(), 'q1', question);
		const [source] = mockGenerateDraft.mock.calls[0][0].sources;
		expect(source.declaredPopulation).toBe(5);
		expect(source.suggestions).toEqual([
			{
				statementId: 's1',
				sourceId: 'q1',
				text: 'A',
				consensus: 0.33,
				averageEvaluation: 1,
				numberOfEvaluators: 5,
			},
		]);
	});

	it('still writes the agreement, as "size not defined", when the lookup fails', async () => {
		mockResolvePopulation.mockRejectedValue(new Error('offline'));

		await generate(question as never, 'agreement', false, 'admin-1');

		const [source] = mockGenerateDraft.mock.calls[0][0].sources;
		expect(source).not.toHaveProperty('declaredPopulation');
		expect(mockLogError).toHaveBeenCalledWith(
			expect.any(Error),
			expect.objectContaining({
				operation: 'deliberation.generateAgreement.resolvePopulation',
				statementId: 'q1',
			}),
		);
	});
});
