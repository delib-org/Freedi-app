import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedUserId, unauthorizedResponse } from '@/lib/auth/requestIdentity';
import { postToCloudFunction } from '@/lib/api/cloudFunction';
import { ERROR_MESSAGES, PHRASING_HELP } from '@/constants/common';
import { logError, ValidationError } from '@/lib/utils/errorHandling';
import { checkRateLimit, RATE_LIMITS } from '@/lib/utils/rateLimit';
import { AI_UID_RATE_LIMIT, checkVerifiedUidLimit } from '@/lib/utils/verifiedUidRateLimit';

const OPERATION = 'api.phraseAnswer';
const STATUS_BAD_REQUEST = 400;
const STATUS_SERVER_ERROR = 500;
const STATUS_UNAVAILABLE = 503;

interface PhrasingReply {
  improvedTitle?: unknown;
  error?: unknown;
}

function failure(status: number, error: string = ERROR_MESSAGES.GENERIC): NextResponse {
  return NextResponse.json({ error }, { status });
}

/** `improveSuggestion` lives next to the similarity function, as the other proxies assume. */
function improveSuggestionEndpoint(): string | undefined {
  return process.env.CHECK_SIMILARITIES_ENDPOINT?.replace(
    'findSimilarStatements',
    'improveSuggestion'
  ).replace('checkForSimilarStatements', 'improveSuggestion');
}

/**
 * POST /api/ai/phrase-answer
 * A clear, neutral wording of the participant's own answer, from the Cloud
 * Function `improveSuggestion` in mode 'phrasing' (the main app's prompt).
 * Nothing is saved: the reply is a proposal the participant may use or drop.
 *
 * Body: `{ title, parentTitle? }`. Reply: `{ improvedTitle }`.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = checkRateLimit(request, RATE_LIMITS.SENSITIVE);
  if (rateLimitResponse) return rateLimitResponse;

  let userId: string | null = null;

  try {
    userId = await getVerifiedUserId(request);
    if (!userId) return unauthorizedResponse();

    const uidLimit = await checkVerifiedUidLimit(userId, AI_UID_RATE_LIMIT.phraseAnswer);
    if (uidLimit) return uidLimit;

    const body: unknown = await request.json().catch(() => null);
    const { title, parentTitle } = (body ?? {}) as Record<string, unknown>;
    if (typeof title !== 'string' || !title.trim()) {
      return failure(STATUS_BAD_REQUEST, 'title is required');
    }
    if (title.length > PHRASING_HELP.MAX_INPUT_LENGTH) {
      return failure(STATUS_BAD_REQUEST, 'title is too long');
    }

    const endpoint = improveSuggestionEndpoint();
    if (!endpoint) {
      logError(new ValidationError('CHECK_SIMILARITIES_ENDPOINT not configured'), {
        operation: OPERATION,
        userId,
      });

      return failure(STATUS_UNAVAILABLE);
    }

    const result = await postToCloudFunction<PhrasingReply>(
      endpoint,
      {
        mode: 'phrasing',
        title: title.trim(),
        ...(typeof parentTitle === 'string' && parentTitle.trim()
          ? { parentTitle: parentTitle.trim().slice(0, PHRASING_HELP.MAX_INPUT_LENGTH) }
          : {}),
      },
      { authorization: request.headers.get('authorization') }
    );

    if (result.kind === 'unavailable') {
      logError(new Error('Phrasing service returned a non-JSON page'), {
        operation: OPERATION,
        userId,
        metadata: { status: result.status, attempts: result.attempts, preview: result.preview },
      });

      return failure(STATUS_UNAVAILABLE);
    }

    const { improvedTitle } = result.data;
    if (!result.ok) {
      logError(new Error('Phrasing service refused the request'), {
        operation: OPERATION,
        userId,
        metadata: { status: result.status, error: result.data.error },
      });

      return failure(result.status);
    }
    if (typeof improvedTitle !== 'string' || !improvedTitle.trim()) {
      logError(new Error('Phrasing service returned no wording'), { operation: OPERATION, userId });

      return failure(STATUS_SERVER_ERROR);
    }

    return NextResponse.json({ improvedTitle: improvedTitle.trim() });
  } catch (error) {
    logError(error, { operation: OPERATION, userId: userId ?? undefined });

    return failure(STATUS_SERVER_ERROR);
  }
}
