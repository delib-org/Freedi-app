import {
	buildMeaningCheckInput,
	MEANING_CHECK_SYSTEM,
	MEANINGLESS_CATEGORY,
	parseMeaningVerdict,
} from '@freedi/shared-types';
import { GEMINI_MODEL, getGenAI } from '../config/gemini';
import { logError } from '../utils/errorHandling';
import { checkForInappropriateContent } from './ai-service';

/** The verdict is a handful of tokens. */
const MEANING_MAX_OUTPUT_TOKENS = 64;

type ContentCheck = Awaited<ReturnType<typeof checkForInappropriateContent>>;

/**
 * True when the text says nothing a reader can understand. Never throws and
 * fails open: when the model cannot answer, the author gets the benefit.
 */
export async function isMeaningless(text: string): Promise<boolean> {
	try {
		const model = getGenAI().getGenerativeModel({
			model: GEMINI_MODEL,
			systemInstruction: MEANING_CHECK_SYSTEM,
			generationConfig: {
				temperature: 0,
				maxOutputTokens: MEANING_MAX_OUTPUT_TOKENS,
				responseMimeType: 'application/json',
				reasoningEffort: 'none',
			},
		});
		const result = await model.generateContent({
			contents: [{ role: 'user', parts: [{ text: buildMeaningCheckInput(text) }] }],
		});

		return parseMeaningVerdict(result.response.text());
	} catch (error) {
		logError(error, { operation: 'submissionCheck.isMeaningless' });

		return false;
	}
}

/**
 * Moderation plus the meaning check, side by side so the second adds no wait.
 * Abuse outranks gibberish when a text is both.
 */
export async function checkMeaningfulSubmission(text: string): Promise<ContentCheck> {
	const [moderation, meaningless] = await Promise.all([
		checkForInappropriateContent(text),
		isMeaningless(text),
	]);
	if (moderation.isInappropriate || !meaningless) return moderation;

	return {
		isInappropriate: true,
		category: MEANINGLESS_CATEGORY,
		reason: "We couldn't understand this text. Please write it in clear words.",
	};
}
