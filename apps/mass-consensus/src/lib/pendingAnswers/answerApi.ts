/**
 * The add-an-answer API calls (prepare, detect-multi, check-similar, merge,
 * submit) and how their refusals are read. No decisions are made here — see
 * answerPipeline.ts for what happens with the replies.
 */

import type { Statement } from '@freedi/shared-types';
import { API, ERROR_MESSAGES } from '@/constants/common';
import { trackSolutionSubmitted } from '@/lib/analytics';
import { participantFetch } from '@/lib/firebase/participantFetch';
import { logError, NetworkError } from '@/lib/utils/errorHandling';
import { moderationMessageKey } from '@/lib/utils/moderationMessage';
import { isAddDisabledResponse, isMergeRefusedAsDifferentIdea } from '@/lib/utils/participantOptions';
import type {
  DetectedSuggestion,
  MultiSuggestionResponse,
  PrepareSuggestionResponse,
  SimilarCheckResponse,
} from '@/types/api';
import type { AnswerRequest, PendingAnswerRefusal } from './types';

const STATUS_BAD_REQUEST = 400;
const STATUS_FORBIDDEN = 403;

/** `code` values the submit route sends with a refusal. */
const SUBMIT_CODES = {
  MIN_WORDS: 'MIN_WORDS',
  LIMIT_REACHED: 'LIMIT_REACHED',
} as const;

/** The server refused the answer for a reason the participant can be told. */
export class AnswerRefusedError extends Error {
  constructor(public readonly refusal: PendingAnswerRefusal) {
    super(`Answer refused: ${refusal.reason}`);
    this.name = 'AnswerRefusedError';
  }
}

/** What the server made of the text, whichever path produced it. */
export interface AnswerAnalysis {
  multi: { isMultipleSuggestions: boolean; suggestions: DetectedSuggestion[] };
  similarStatements: Statement[];
  /** Per split piece, aligned with `multi.suggestions`; only from the prepare path. */
  pieces?: { similarStatements: Statement[] }[];
}

interface RefusalBody {
  code?: string;
  category?: string;
  minWords?: number;
  error?: string;
}

/**
 * POST with a time limit: a request that never answers is aborted, so it
 * fails as a network error instead of holding up every answer queued behind it.
 */
async function postJson(url: string, body: Record<string, unknown>, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API.REQUEST_TIMEOUT);

  try {
    return await participantFetch(url, {
      ...init,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** A refusal body, or an empty one when the reply is not JSON (gateway HTML). */
async function readRefusalBody(response: Response): Promise<RefusalBody> {
  try {
    const body: unknown = await response.json();

    return typeof body === 'object' && body !== null ? (body as RefusalBody) : {};
  } catch {
    return {};
  }
}

function moderationRefusal(category?: string): PendingAnswerRefusal {
  return { reason: 'moderation', messageKey: moderationMessageKey(category) };
}

/** Refusal of the analysis calls: 400 = moderation, 403 = closed or limit. */
function analysisRefusal(status: number, body: RefusalBody): PendingAnswerRefusal | null {
  if (isAddDisabledResponse(body)) return { reason: 'addDisabled' };
  if (status === STATUS_BAD_REQUEST) return moderationRefusal(body.category);
  if (status === STATUS_FORBIDDEN) return { reason: 'limit' };

  return null;
}

/** Refusal of the submit call, or null when it failed for no reason we can name. */
function submitRefusal(status: number, body: RefusalBody): PendingAnswerRefusal | null {
  if (isAddDisabledResponse(body)) return { reason: 'addDisabled' };
  if (body.code === SUBMIT_CODES.MIN_WORDS && typeof body.minWords === 'number') {
    return { reason: 'minWords', count: body.minWords };
  }
  if (body.code === SUBMIT_CODES.LIMIT_REACHED || status === STATUS_FORBIDDEN) return { reason: 'limit' };
  // Too short, too long, not real words: all are fixed by rewording
  if (status === STATUS_BAD_REQUEST) return moderationRefusal(body.category);

  return null;
}

/**
 * One round trip: moderation, split detection and similar answers together.
 * Returns null when the endpoint is not available (not deployed yet, gateway
 * error) so the caller can use the older two-call path.
 */
export async function requestPrepare(request: AnswerRequest): Promise<AnswerAnalysis | null> {
  const { questionId, text, author, settings } = request;
  const response = await postJson(`/api/statements/${questionId}/prepare`, {
    userInput: text,
    checkPieces: settings.autoMergeSimilar,
  });

  if (response.status === STATUS_BAD_REQUEST || response.status === STATUS_FORBIDDEN) {
    const refusal = analysisRefusal(response.status, await readRefusalBody(response));
    if (refusal) throw new AnswerRefusedError(refusal);
  }

  if (!response.ok) {
    logError(new NetworkError(`prepare returned ${response.status}`), {
      operation: 'answerApi.requestPrepare.fallback',
      userId: author.userId,
      questionId,
      metadata: { status: response.status },
    });

    return null;
  }

  const data: PrepareSuggestionResponse = await response.json();
  if (!data.ok) return null;

  return {
    multi: data.multi,
    similarStatements: data.similar.similarStatements ?? [],
    pieces: data.pieces,
  };
}

/** Split detection of the older path; a failure only means "not several answers". */
async function readMultiDetection(
  response: Response,
  request: AnswerRequest,
): Promise<AnswerAnalysis['multi']> {
  const notMultiple = { isMultipleSuggestions: false, suggestions: [] };

  if (response.status === STATUS_BAD_REQUEST) {
    // Content moderation blocked this input — do NOT allow submission
    throw new AnswerRefusedError(moderationRefusal((await readRefusalBody(response)).category));
  }

  try {
    if (!response.ok) throw new NetworkError(`detect-multi returned ${response.status}`);
    const data: MultiSuggestionResponse = await response.json();

    return {
      isMultipleSuggestions: data.ok && data.isMultipleSuggestions,
      suggestions: data.suggestions ?? [],
    };
  } catch (error) {
    logError(error, {
      operation: 'answerApi.readMultiDetection',
      userId: request.author.userId,
      questionId: request.questionId,
      metadata: { status: response.status },
    });

    return notMultiple;
  }
}

/** Older path: split detection and similar check as two parallel calls. */
export async function requestLegacyAnalysis(request: AnswerRequest): Promise<AnswerAnalysis> {
  const { questionId, text } = request;
  const [multiResponse, similarResponse] = await Promise.all([
    postJson(`/api/statements/${questionId}/detect-multi`, { userInput: text }),
    postJson(`/api/statements/${questionId}/check-similar`, { userInput: text }),
  ]);

  // The similar check carries the refusals that matter most, so it is read first
  if (!similarResponse.ok) {
    const body = await readRefusalBody(similarResponse);
    const refusal = analysisRefusal(similarResponse.status, body);
    if (refusal) throw new AnswerRefusedError(refusal);
    throw new NetworkError(body.error || ERROR_MESSAGES.CHECK_SIMILAR_FAILED);
  }

  const similar: SimilarCheckResponse = await similarResponse.json();

  return {
    multi: await readMultiDetection(multiResponse, request),
    similarStatements: similar.similarStatements ?? [],
  };
}

/**
 * Create a brand-new answer (the author's +1 is written server-side).
 * `init` lets a page that is unloading send it with `keepalive`.
 */
export async function createAnswer(
  request: AnswerRequest,
  text: string,
  init?: RequestInit,
): Promise<void> {
  const response = await postJson(
    `/api/statements/${request.questionId}/submit`,
    { solutionText: text, existingStatementId: null, surveyId: request.author.surveyId },
    init,
  );

  if (!response.ok) {
    const body = await readRefusalBody(response);
    const refusal = submitRefusal(response.status, body);
    if (refusal) throw new AnswerRefusedError(refusal);
    throw new NetworkError(body.error || ERROR_MESSAGES.SUBMIT_FAILED);
  }

  const data: { action?: string } = await response.json();
  trackSolutionSubmitted(request.questionId, request.author.userId, data.action === 'created');
}

/**
 * Merge `text` into an existing answer. Returns the id of the answer that now
 * carries the merged content, or null when the server's same-idea judge
 * refused the merge — the caller then adds the text as a new answer.
 */
export async function mergeInto(
  request: AnswerRequest,
  merge: { targetStatementId: string; text: string; autoMerge: boolean },
): Promise<string | null> {
  const { targetStatementId, text, autoMerge } = merge;
  const response = await postJson(`/api/statements/${request.questionId}/merge`, {
    targetStatementId,
    solutionText: text,
    autoMerge,
    surveyId: request.author.surveyId,
  });

  if (!response.ok) {
    const body = await readRefusalBody(response);
    if (isMergeRefusedAsDifferentIdea(response.status, body)) return null;
    // The merge route refuses a text for the same reasons the submit route does
    const refusal = submitRefusal(response.status, body);
    if (refusal) throw new AnswerRefusedError(refusal);
    throw new NetworkError(body.error || ERROR_MESSAGES.MERGE_FAILED);
  }

  const data: { statementId?: string } = await response.json();
  trackSolutionSubmitted(request.questionId, request.author.userId, false); // false = merged, not created

  return data.statementId ?? targetStatementId;
}

/**
 * The closest existing answer for one piece of text, or null when nothing is
 * similar enough. The server also checks the text's content: that refusal is
 * thrown. Any other failure counts as "nothing similar" so the piece is still
 * added as a new answer.
 */
export async function findMergeTarget(request: AnswerRequest, text: string): Promise<string | null> {
  try {
    const response = await postJson(`/api/statements/${request.questionId}/check-similar`, {
      userInput: text,
    });
    if (response.status === STATUS_BAD_REQUEST) {
      throw new AnswerRefusedError(moderationRefusal((await readRefusalBody(response)).category));
    }
    if (!response.ok) return null;

    const data: SimilarCheckResponse = await response.json();

    return data.similarStatements?.[0]?.statementId ?? null;
  } catch (error) {
    if (error instanceof AnswerRefusedError) throw error;
    logError(error, {
      operation: 'answerApi.findMergeTarget',
      userId: request.author.userId,
      questionId: request.questionId,
    });

    return null;
  }
}
