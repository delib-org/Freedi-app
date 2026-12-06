import firebaseConfig from '@/controllers/db/configKey';
import { functionConfig } from '@freedi/shared-types';
import { AuthenticationError, logError, NetworkError } from '@/utils/errorHandling';
import { PHRASING_HELP } from '@/constants/common';
import { getAuthHeaders } from '@/controllers/db/authHeaders';

// Helper to get environment variables
// In tests, babel-plugin-transform-vite-meta-env transforms import.meta.env to process.env
const getEnvVar = (key: string): string | undefined => {
	return import.meta.env[key];
};

// Endpoint configuration
const getImproveSuggestionEndpoint = () => {
	return location.hostname === 'localhost'
		? `http://localhost:5001/${firebaseConfig.projectId}/${functionConfig.region}/improveSuggestion`
		: getEnvVar('VITE_APP_IMPROVE_SUGGESTION_ENDPOINT') ||
				`https://${functionConfig.region}-${firebaseConfig.projectId}.cloudfunctions.net/improveSuggestion`;
};

interface ImproveSuggestionRequest {
	title: string;
	description?: string;
	instructions?: string;
	parentTitle?: string;
	parentDescription?: string;
}

interface ImproveSuggestionResponse {
	improvedTitle: string;
	improvedDescription?: string;
	detectedLanguage: string;
}

/**
 * Calls the Firebase function to improve a suggestion using AI
 * @param title - The original suggestion title
 * @param description - The original suggestion description
 * @param instructions - Optional user instructions for improvement
 * @param parentTitle - The parent statement's title (question) for context
 * @param parentDescription - The parent statement's description for context
 * @returns Promise containing the improved title, description and detected language
 */
export async function improveSuggestion(
	title: string,
	description?: string,
	instructions?: string,
	parentTitle?: string,
	parentDescription?: string,
): Promise<ImproveSuggestionResponse> {
	try {
		const endpoint = getImproveSuggestionEndpoint();

		const requestBody: ImproveSuggestionRequest = {
			title,
			description,
			instructions,
			parentTitle,
			parentDescription,
		};

		const response = await fetch(endpoint, {
			method: 'POST',
			headers: await getAuthHeaders(),
			body: JSON.stringify(requestBody),
		});

		if (!response.ok) {
			const errorData = await response.json().catch(() => ({}));
			throw new Error(errorData.message || `Failed to improve suggestion: ${response.statusText}`);
		}

		const data: ImproveSuggestionResponse = await response.json();

		if (!data.improvedTitle) {
			throw new Error('Invalid response from improvement service');
		}

		return data;
	} catch (error) {
		logError(error, {
			operation: 'services.suggestionImprovement.errorData',
			metadata: { message: 'Error improving suggestion:' },
		});
		throw error;
	}
}

/**
 * Improve suggestion with timeout to prevent long waits
 * @param title - The original suggestion title
 * @param description - The original suggestion description
 * @param instructions - Optional user instructions for improvement
 * @param parentTitle - The parent statement's title (question) for context
 * @param parentDescription - The parent statement's description for context
 * @param timeoutMs - Timeout in milliseconds (default: 45000)
 * @returns Promise containing the improved title, description and detected language
 */
export async function improveSuggestionWithTimeout(
	title: string,
	description?: string,
	instructions?: string,
	parentTitle?: string,
	parentDescription?: string,
	timeoutMs: number = 45000,
): Promise<ImproveSuggestionResponse> {
	const timeoutPromise = new Promise<never>((_, reject) => {
		setTimeout(() => reject(new Error('Improvement request timed out')), timeoutMs);
	});

	try {
		return await Promise.race([
			improveSuggestion(title, description, instructions, parentTitle, parentDescription),
			timeoutPromise,
		]);
	} catch (error) {
		if (error instanceof Error && error.message === 'Improvement request timed out') {
			logError(new Error('Suggestion improvement timed out'), {
				operation: 'services.suggestionImprovement.timeoutPromise',
			});
		}
		throw error;
	}
}

export interface PhrasingHelpRequest {
	title: string;
	description?: string;
	/** The question being answered, as context for the wording. */
	parentTitle?: string;
}

/**
 * 'error' may be tried again. 'unavailable' may not for now: offline, not
 * signed in, or the rate limit was reached.
 */
export type PhrasingHelpResult =
	| { status: 'ok'; title: string; description: string }
	| { status: 'error' }
	| { status: 'unavailable' };

const PHRASING_OPERATION = 'services.suggestionImprovement.requestPhrasingHelp';
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY_REQUESTS = 429;
const UNAVAILABLE_STATUSES: readonly number[] = [HTTP_UNAUTHORIZED, HTTP_TOO_MANY_REQUESTS];

function isBrowserOffline(): boolean {
	return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function readProposal(data: unknown): PhrasingHelpResult {
	const fields = (data ?? {}) as Record<string, unknown>;
	const { improvedTitle, improvedDescription } = fields;
	if (typeof improvedTitle !== 'string' || !improvedTitle.trim()) {
		throw new NetworkError('Phrasing help returned no wording', { operation: PHRASING_OPERATION });
	}

	return {
		status: 'ok',
		title: improvedTitle.trim(),
		description: typeof improvedDescription === 'string' ? improvedDescription.trim() : '',
	};
}

/**
 * Asks `improveSuggestion` (mode 'phrasing') for a clear, neutral wording of an answer.
 * Never throws: the caller shows one of three states. Gives up after
 * PHRASING_HELP.REQUEST_TIMEOUT_MS; `signal` lets the caller stop waiting earlier.
 */
export async function requestPhrasingHelp(
	request: PhrasingHelpRequest,
	signal?: AbortSignal,
): Promise<PhrasingHelpResult> {
	if (isBrowserOffline()) return { status: 'unavailable' };

	const controller = new AbortController();
	const abort = () => controller.abort();
	const timer = setTimeout(abort, PHRASING_HELP.REQUEST_TIMEOUT_MS);
	signal?.addEventListener('abort', abort);

	try {
		const response = await fetch(getImproveSuggestionEndpoint(), {
			method: 'POST',
			headers: await getAuthHeaders(),
			body: JSON.stringify({ ...request, mode: 'phrasing' }),
			signal: controller.signal,
		});
		if (UNAVAILABLE_STATUSES.includes(response.status)) return { status: 'unavailable' };
		if (!response.ok) {
			throw new NetworkError('Phrasing help request failed', {
				operation: PHRASING_OPERATION,
				status: response.status,
			});
		}

		return readProposal(await response.json());
	} catch (error) {
		if (error instanceof AuthenticationError) return { status: 'unavailable' };
		// The person stopped waiting; nothing went wrong.
		if (!signal?.aborted) {
			logError(error, {
				operation: PHRASING_OPERATION,
				metadata: { timedOut: controller.signal.aborted, titleLength: request.title.length },
			});
		}

		return { status: 'error' };
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener('abort', abort);
	}
}
