import type { StatementWithEvaluation } from '../integration-ai-service';

/**
 * The synthesis writer must report FAILURE, never fabricate success: a thrown
 * model error, unparseable JSON and an answer with no title are all
 * `failed: true`, distinct from a real synthesis and from a refusal.
 */

const generateContent = jest.fn();
jest.mock('../../config/gemini', () => ({
	LLM_MODEL_FAST: 'fast',
	LLM_MODEL_HEAVY: 'heavy',
	getGenAI: () => ({
		getGenerativeModel: () => ({ generateContent }),
	}),
}));
jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('firebase-admin/firestore', () => ({ getFirestore: jest.fn() }));

import { generateSynthesizedProposal } from '../integration-ai-service';

const inputs: StatementWithEvaluation[] = [
	{
		statementId: 'a',
		statement: 'Run buses more often at peak hours',
		paragraphsText: '',
		numberOfEvaluators: 5,
		consensus: 0.4,
		sumEvaluations: 2,
	},
	{
		statementId: 'b',
		statement: 'More frequent buses in rush hour',
		paragraphsText: '',
		numberOfEvaluators: 3,
		consensus: 0.3,
		sumEvaluations: 1,
	},
];

const reply = (text: string) => ({ response: { text: () => text } });

beforeEach(() => {
	jest.clearAllMocks();
});

describe('generateSynthesizedProposal failure reporting', () => {
	it('a thrown model error yields failed: true, not a fabricated synthesis', async () => {
		generateContent.mockRejectedValueOnce(new Error('503 upstream'));

		const result = await generateSynthesizedProposal(inputs, 'Q?', { heavyModel: 'heavy' });

		expect(result).toMatchObject({ cannotSynthesize: false, failed: true });
		expect(result).not.toHaveProperty('title');
	});

	it('unparseable JSON yields failed: true', async () => {
		generateContent.mockResolvedValueOnce(reply('this is not json {'));

		const result = await generateSynthesizedProposal(inputs, 'Q?', { heavyModel: 'heavy' });

		expect(result).toMatchObject({ failed: true });
	});

	it('a parsed answer with an empty title yields failed: true', async () => {
		generateContent.mockResolvedValueOnce(
			reply(JSON.stringify({ cannotSynthesize: false, title: '   ', description: '' })),
		);

		const result = await generateSynthesizedProposal(inputs, 'Q?', { heavyModel: 'heavy' });

		expect(result).toMatchObject({ failed: true, reason: 'empty-title' });
	});

	it('a real answer is a synthesis and is not marked failed', async () => {
		generateContent.mockResolvedValueOnce(
			reply(
				JSON.stringify({ cannotSynthesize: false, title: 'Run buses more often', paragraphs: [] }),
			),
		);

		const result = await generateSynthesizedProposal(inputs, 'Q?', { heavyModel: 'heavy' });

		expect(result).toMatchObject({ cannotSynthesize: false, title: 'Run buses more often' });
		expect('failed' in result && result.failed).toBeFalsy();
	});

	it('a refusal stays a refusal, not a failure', async () => {
		generateContent.mockResolvedValueOnce(
			reply(JSON.stringify({ cannotSynthesize: true, reason: 'distinct actions' })),
		);

		const result = await generateSynthesizedProposal(inputs, 'Q?', { heavyModel: 'heavy' });

		expect(result).toMatchObject({ cannotSynthesize: true, reason: 'distinct actions' });
	});

	it('the single-statement shortcut is unchanged', async () => {
		const result = await generateSynthesizedProposal([inputs[0]], 'Q?');

		expect(result).toMatchObject({ cannotSynthesize: false, title: inputs[0].statement });
		expect(generateContent).not.toHaveBeenCalled();
	});
});

describe('SYNTHESIS_RUBRIC (byte-stable cached prefix)', () => {
	it('claims no prior verification of the sources', async () => {
		generateContent.mockResolvedValueOnce(reply('{}'));
		await generateSynthesizedProposal(inputs, 'Q?', { heavyModel: 'heavy' });
		const prompt: string = generateContent.mock.calls[0][0];

		expect(prompt).not.toContain('verified');
		expect(prompt).not.toContain('upstream pipeline');
		expect(prompt).toContain('nominated as possibly the same idea');
	});

	it('matches the reviewed rubric text exactly - edit the snapshot only on purpose', async () => {
		generateContent.mockResolvedValueOnce(reply('{}'));
		await generateSynthesizedProposal(inputs, 'Q?', { heavyModel: 'heavy' });
		const prompt: string = generateContent.mock.calls[0][0];
		const rubric = prompt.slice(0, prompt.indexOf('\n\n────'));

		expect(rubric).toMatchSnapshot();
	});
});
