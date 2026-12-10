/**
 * Client for the `improveSuggestion` Cloud Function. Two modes:
 * - comment-driven: the suggestion author asks AI to redraft their suggestion
 *   from the comments they marked helpful (`requestImprovedDraft`);
 * - phrasing: someone writing a new suggestion asks for a clear, neutral
 *   wording of it (`requestPhrasingHelp`).
 * The function is a plain HTTP endpoint (not a callable), mirroring the main
 * app's `src/services/suggestionImprovement.ts` wiring.
 */

import { Statement } from '@freedi/shared-types';
import { auth } from '@/lib/firebase';
import { logError } from '@/lib/logError';
import type { PhrasingHelpResult } from '@/lib/phrasing/phrasingState';

const FUNCTIONS_REGION = 'me-west1';
const MS_PER_SECOND = 1000;
const REQUEST_TIMEOUT_MS = 45 * MS_PER_SECOND;
/** How long a phone waits for a wording before the request is given up. */
export const PHRASING_REQUEST_TIMEOUT_MS = 20 * MS_PER_SECOND;
const PHRASING_OPERATION = 'improveSuggestion.requestPhrasingHelp';
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY_REQUESTS = 429;
const UNAVAILABLE_STATUSES: readonly number[] = [HTTP_UNAUTHORIZED, HTTP_TOO_MANY_REQUESTS];

/** Nobody is signed in, so there is no ID token to send. */
class NotSignedInError extends Error {
	constructor() {
		super('improveSuggestion needs a signed-in user');
		this.name = 'NotSignedInError';
	}
}

export interface ImprovePayload {
	title: string;
	description?: string;
	parentTitle?: string;
	parentDescription?: string;
	comments: { content: string }[];
}

export interface ImproveResult {
	improvedTitle: string;
	improvedDescription?: string;
	detectedLanguage?: string;
}

/**
 * Flatten one chat message back to plain text: the title line plus any
 * paragraph lines. Multi-paragraph messages store their body in `description`
 * joined with ' | ' (regenerated server-side from the paragraph children) —
 * same convention ChatMessage uses to render them.
 */
export function messageToCommentContent(message: Statement): string {
	const body = message.description ? message.description.split(' | ').map((s) => s.trim()) : [];

	return [message.statement ?? '', ...body].filter((s) => s.length > 0).join('\n');
}

/**
 * Build the request body for the comment-driven improvement call. The
 * suggestion's paragraph children become the `description` (newline-joined);
 * the question provides parent context so the AI keeps the redraft on-topic.
 */
export function buildImprovePayload(
	option: Statement,
	paragraphs: Statement[] | null,
	question: Statement | null,
	helpfulMessages: Statement[],
): ImprovePayload {
	const body = (paragraphs ?? []).map((p) => p.statement ?? '').filter((s) => s.trim().length > 0);

	return {
		title: option.statement ?? '',
		description: body.length > 0 ? body.join('\n') : undefined,
		parentTitle: question?.statement || undefined,
		parentDescription: question?.description || undefined,
		comments: helpfulMessages
			.map((msg) => ({ content: messageToCommentContent(msg) }))
			.filter((c) => c.content.length > 0),
	};
}

/**
 * Compose the AI result into the textarea shape `updateSuggestion` parses
 * back: first line is the title, each following line becomes a paragraph
 * child.
 */
export function composeDraftText(improvedTitle: string, improvedDescription?: string): string {
	const lines = [improvedTitle, ...(improvedDescription ?? '').split('\n')]
		.map((s) => s.trim())
		.filter((s) => s.length > 0);

	return lines.join('\n');
}

function getEndpoint(): string {
	const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string;
	if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
		return `http://localhost:5001/${projectId}/${FUNCTIONS_REGION}/improveSuggestion`;
	}

	return `https://${FUNCTIONS_REGION}-${projectId}.cloudfunctions.net/improveSuggestion`;
}

/** POST a body to the function with the caller's ID token. */
async function postToImproveSuggestion(body: object, signal?: AbortSignal): Promise<Response> {
	await auth.authStateReady();
	const idToken = await auth.currentUser?.getIdToken();
	if (!idToken) throw new NotSignedInError();

	return fetch(getEndpoint(), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
		body: JSON.stringify(body),
		signal,
	});
}

/** POST the payload to the function, racing a 45s timeout. */
export async function requestImprovedDraft(payload: ImprovePayload): Promise<ImproveResult> {
	const request = (async () => {
		const response = await postToImproveSuggestion(payload);

		if (!response.ok) {
			throw new Error(`improveSuggestion failed: HTTP ${response.status}`);
		}

		const result = (await response.json()) as ImproveResult;
		if (!result.improvedTitle || typeof result.improvedTitle !== 'string') {
			throw new Error('improveSuggestion returned no improvedTitle');
		}

		return result;
	})();

	const timeout = new Promise<never>((_, reject) => {
		setTimeout(() => reject(new Error('improveSuggestion timed out')), REQUEST_TIMEOUT_MS);
	});

	return Promise.race([request, timeout]);
}

export interface PhrasingHelpRequest {
	title: string;
	description?: string;
	/** The question being answered, as context for the wording. */
	parentTitle?: string;
}

function isBrowserOffline(): boolean {
	return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function readProposal(data: unknown): PhrasingHelpResult {
	const fields = (data ?? {}) as Record<string, unknown>;
	const { improvedTitle, improvedDescription } = fields;
	if (typeof improvedTitle !== 'string' || !improvedTitle.trim()) {
		throw new Error('Phrasing help returned no wording');
	}

	return {
		status: 'ok',
		title: improvedTitle.trim(),
		description: typeof improvedDescription === 'string' ? improvedDescription.trim() : '',
	};
}

/**
 * Asks `improveSuggestion` (mode 'phrasing') for a clear, neutral wording of a
 * new suggestion. Never throws: the caller shows one of three states. Gives up
 * after PHRASING_REQUEST_TIMEOUT_MS; `signal` lets the caller stop waiting
 * earlier.
 */
export async function requestPhrasingHelp(
	request: PhrasingHelpRequest,
	signal?: AbortSignal,
): Promise<PhrasingHelpResult> {
	if (isBrowserOffline()) return { status: 'unavailable' };

	const controller = new AbortController();
	const abort = (): void => controller.abort();
	const timer = setTimeout(abort, PHRASING_REQUEST_TIMEOUT_MS);
	if (signal?.aborted) abort();
	signal?.addEventListener('abort', abort);

	try {
		const response = await postToImproveSuggestion(
			{ ...request, mode: 'phrasing' },
			controller.signal,
		);
		if (UNAVAILABLE_STATUSES.includes(response.status)) return { status: 'unavailable' };
		if (!response.ok) throw new Error(`Phrasing help request failed: HTTP ${response.status}`);

		return readProposal(await response.json());
	} catch (error) {
		if (error instanceof NotSignedInError) return { status: 'unavailable' };
		// The writer stopped waiting; nothing went wrong.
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
