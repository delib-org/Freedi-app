let reply: () => Promise<string>;
jest.mock('../../config/gemini', () => ({
	GEMINI_MODEL: 'test-model',
	getGenAI: () => ({
		getGenerativeModel: () => ({
			generateContent: async () => {
				const text = await reply();

				return { response: { text: () => text } };
			},
		}),
	}),
}));
jest.mock('../../utils/errorHandling', () => ({ logError: jest.fn() }));

const checkForInappropriateContent = jest.fn();
jest.mock('../ai-service', () => ({
	checkForInappropriateContent: (...args: unknown[]) => checkForInappropriateContent(...args),
}));

import { logError } from '../../utils/errorHandling';
import { checkMeaningfulSubmission } from '../submission-check-service';

beforeEach(() => {
	jest.clearAllMocks();
	checkForInappropriateContent.mockResolvedValue({ isInappropriate: false });
	reply = async () => '{"meaningless": false}';
});

describe('checkMeaningfulSubmission', () => {
	it('accepts text that means something', async () => {
		expect(await checkMeaningfulSubmission('more trees')).toEqual({ isInappropriate: false });
	});

	it('refuses gibberish as meaningless', async () => {
		reply = async () => '{"meaningless": true}';

		expect(await checkMeaningfulSubmission('asdf qwer')).toMatchObject({
			isInappropriate: true,
			category: 'meaningless',
		});
	});

	it('reports abuse as abuse even when it is also gibberish', async () => {
		reply = async () => '{"meaningless": true}';
		checkForInappropriateContent.mockResolvedValue({
			isInappropriate: true,
			category: 'profanity',
		});

		expect((await checkMeaningfulSubmission('x')).category).toBe('profanity');
	});

	it.each([
		['the model is down', () => Promise.reject(new Error('down'))],
		['the verdict is unreadable', () => Promise.resolve('maybe')],
	])('lets the text through and logs when %s', async (_name, failing) => {
		reply = failing;

		expect(await checkMeaningfulSubmission('more trees')).toEqual({ isInappropriate: false });
		expect(logError).toHaveBeenCalledTimes(1);
	});
});
