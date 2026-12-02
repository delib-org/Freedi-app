import type { Request, Response } from 'firebase-functions/v1';

const improveSuggestion = jest.fn();
const suggestPhrasing = jest.fn();

jest.mock('../services/ai-service', () => ({
	improveSuggestion: (...args: unknown[]) => improveSuggestion(...args),
}));
jest.mock('../services/phrasing-help', () => ({
	PHRASING_MAX_INPUT_LENGTH: 20,
	suggestPhrasing: (...args: unknown[]) => suggestPhrasing(...args),
}));
jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() },
}));

import { handleImproveSuggestion } from '../fn_improveSuggestion';

async function post(body: Record<string, unknown>) {
	const json = jest.fn((_body: unknown) => undefined);
	const status = jest.fn((_code: number) => ({ json }));
	await handleImproveSuggestion(
		{ method: 'POST', body } as unknown as Request,
		{ status } as unknown as Response,
	);

	return { status: status.mock.calls[0]?.[0], body: json.mock.calls[0]?.[0] };
}

describe('handleImproveSuggestion', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		improveSuggestion.mockResolvedValue({ improvedTitle: 'Better', detectedLanguage: 'en' });
		suggestPhrasing.mockResolvedValue({ improvedTitle: 'Clearer' });
	});

	it('without a mode, runs the existing improvement exactly as before', async () => {
		const result = await post({ title: 'idea', instructions: 'shorter', parentTitle: 'Q' });

		expect(improveSuggestion).toHaveBeenCalledWith(
			'idea',
			undefined,
			'shorter',
			'Q',
			undefined,
			undefined,
		);
		expect(suggestPhrasing).not.toHaveBeenCalled();
		expect(result).toEqual({
			status: 200,
			body: { improvedTitle: 'Better', improvedDescription: undefined, detectedLanguage: 'en' },
		});
	});

	it('mode "phrasing" runs phrasing help and ignores instructions and comments', async () => {
		const result = await post({
			mode: 'phrasing',
			title: 'idea',
			description: 'why',
			parentTitle: 'Q',
			instructions: 'make it persuasive',
			comments: [{ content: 'add more' }],
		});

		expect(suggestPhrasing).toHaveBeenCalledWith({
			title: 'idea',
			description: 'why',
			parentTitle: 'Q',
		});
		expect(improveSuggestion).not.toHaveBeenCalled();
		expect(result).toEqual({ status: 200, body: { improvedTitle: 'Clearer' } });
	});

	it('refuses an unknown mode, a missing title and a text over the limit', async () => {
		expect((await post({ mode: 'other', title: 'idea' })).status).toBe(400);
		expect((await post({ mode: 'phrasing', title: '  ' })).status).toBe(400);
		expect((await post({ mode: 'phrasing', title: 'x'.repeat(21) })).status).toBe(400);
		expect(suggestPhrasing).not.toHaveBeenCalled();
	});

	it('answers 500 when phrasing help fails', async () => {
		suggestPhrasing.mockRejectedValue(new Error('model down'));

		expect((await post({ mode: 'phrasing', title: 'idea' })).status).toBe(500);
	});
});
