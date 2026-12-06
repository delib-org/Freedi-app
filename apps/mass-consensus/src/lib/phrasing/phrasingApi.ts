/**
 * Client call for phrasing help: a clear, neutral wording of the participant's
 * own answer. Nothing is saved by this call.
 */

import { PHRASING_HELP } from '@/constants/common';
import { participantFetch } from '@/lib/firebase/participantFetch';
import { logError, NetworkError } from '@/lib/utils/errorHandling';

export interface PhrasingHelpRequest {
  /** The participant's answer. */
  text: string;
  /** The question being answered; context only. */
  questionText?: string;
}

export type PhrasingHelpResult =
  | { status: 'ok'; text: string }
  | { status: 'error' }
  | { status: 'unavailable' };

const OPERATION = 'phrasingApi.requestPhrasingHelp';
const STATUS_UNAUTHORIZED = 401;
const STATUS_TOO_MANY_REQUESTS = 429;
const STATUS_SERVICE_UNAVAILABLE = 503;
/** Asking again right away would not help. */
const UNAVAILABLE_STATUSES: readonly number[] = [
  STATUS_UNAUTHORIZED,
  STATUS_TOO_MANY_REQUESTS,
  STATUS_SERVICE_UNAVAILABLE,
];

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function readProposal(data: unknown): PhrasingHelpResult {
  const { improvedTitle } = (data ?? {}) as Record<string, unknown>;
  if (typeof improvedTitle !== 'string' || !improvedTitle.trim()) {
    throw new NetworkError('Phrasing help returned no wording', { operation: OPERATION });
  }

  return { status: 'ok', text: improvedTitle.trim() };
}

/**
 * Asks for a clear, neutral wording of an answer. Never throws: the caller
 * shows one of three states. Gives up after PHRASING_HELP.REQUEST_TIMEOUT_MS;
 * `signal` lets the caller stop waiting earlier.
 */
export async function requestPhrasingHelp(
  { text, questionText }: PhrasingHelpRequest,
  signal?: AbortSignal
): Promise<PhrasingHelpResult> {
  if (isBrowserOffline()) return { status: 'unavailable' };

  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, PHRASING_HELP.REQUEST_TIMEOUT_MS);
  signal?.addEventListener('abort', abort);

  try {
    const response = await participantFetch('/api/ai/phrase-answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: text, parentTitle: questionText }),
      signal: controller.signal,
    });
    if (UNAVAILABLE_STATUSES.includes(response.status)) return { status: 'unavailable' };
    if (!response.ok) {
      throw new NetworkError('Phrasing help request failed', {
        operation: OPERATION,
        status: response.status,
      });
    }

    return readProposal(await response.json());
  } catch (error) {
    // The person stopped waiting; nothing went wrong.
    if (!signal?.aborted) {
      logError(error, {
        operation: OPERATION,
        metadata: { timedOut: controller.signal.aborted, textLength: text.length },
      });
    }

    return { status: 'error' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
