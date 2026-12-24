import { NextRequest, NextResponse } from 'next/server';
import { unauthorizedResponse, verifyParticipant } from '@/lib/auth/requestIdentity';
import { isMeaningfulSuggestion, MIN_MEANINGFUL_WORDS } from '@freedi/shared-types';
import { logError, ValidationError } from '@/lib/utils/errorHandling';
import { ERROR_MESSAGES, VALIDATION } from '@/constants/common';
import { logger } from '@/lib/utils/logger';
import { getAddOptionRefusal } from '@/lib/firebase/addOptionGuard';
import { postToCloudFunction } from '@/lib/api/cloudFunction';
import { releaseTestParticipantById } from '@/lib/firebase/surveys';

const STATUS_CONFLICT = 409;

interface MergeFunctionResponse {
  error?: string;
  statementId?: string;
  mergedStatementId?: string;
  newTitle?: string;
  /** Auto-merge refused: the same-idea judge did not call it the same idea */
  notSameIdea?: boolean;
  verdict?: string;
}

/**
 * POST /api/statements/[id]/merge
 * Merge a new suggestion into an existing statement.
 * This creates a hidden statement for the original input and merges the content.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: questionId } = await params;

  // Parse body at top level to avoid double parsing in catch block
  let parsedBody: {
    targetStatementId?: string;
    solutionText?: string;
    autoMerge?: boolean;
    surveyId?: string;
  } = {};
  let userId: string | undefined;

  try {
    const participant = await verifyParticipant(request);
    if (!participant) {
      return unauthorizedResponse();
    }

    userId = participant.userId;
    const userName = participant.displayName;
    parsedBody = await request.json();
    const { targetStatementId, solutionText, autoMerge, surveyId } = parsedBody;

    // Validate required fields
    if (!targetStatementId) {
      return NextResponse.json(
        { error: 'Target statement ID is required' },
        { status: 400 }
      );
    }

    if (!solutionText || typeof solutionText !== 'string') {
      return NextResponse.json(
        { error: 'Solution text is required' },
        { status: 400 }
      );
    }

    const trimmedText = solutionText.trim();

    if (trimmedText.length < VALIDATION.MIN_SOLUTION_LENGTH) {
      return NextResponse.json(
        { error: `Solution must be at least ${VALIDATION.MIN_SOLUTION_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (!isMeaningfulSuggestion(trimmedText)) {
      return NextResponse.json(
        { error: `Suggestion must have at least ${MIN_MEANINGFUL_WORDS} real words` },
        { status: 400 }
      );
    }

    if (trimmedText.length > VALIDATION.MAX_SOLUTION_LENGTH) {
      return NextResponse.json(
        { error: `Solution must be less than ${VALIDATION.MAX_SOLUTION_LENGTH} characters` },
        { status: 400 }
      );
    }

    // "Admin options only": refuse before any upstream call. A merge adds the
    // participant's text to the pool just as a new option would.
    const refusal = await getAddOptionRefusal(questionId);
    if (refusal) {
      return NextResponse.json(refusal.body, { status: refusal.status });
    }

    // Get Cloud Function endpoint from environment
    const endpoint = process.env.MERGE_STATEMENTS_ENDPOINT;

    if (!endpoint) {
      const error = new ValidationError('MERGE_STATEMENTS_ENDPOINT not configured');
      logError(error, {
        operation: 'api.merge',
        userId,
        metadata: { questionId, targetStatementId },
      });

      return NextResponse.json(
        { error: 'Merge service not configured' },
        { status: 500 }
      );
    }

    logger.info('[Merge] Calling Cloud Function', {
      questionId,
      targetStatementId,
      contentLength: trimmedText.length,
    });

    // Call Cloud Function
    const result = await postToCloudFunction<MergeFunctionResponse>(endpoint, {
      targetStatementId,
      newContent: trimmedText,
      questionId,
      userId,
      userName,
      autoMerge: autoMerge === true,
    }, { authorization: request.headers.get('authorization') });

    if (result.kind === 'unavailable') {
      logError(new Error('Merge service returned a non-JSON page'), {
        operation: 'api.merge',
        userId,
        metadata: { questionId, targetStatementId, status: result.status, attempts: result.attempts, preview: result.preview },
      });

      return NextResponse.json(
        { error: ERROR_MESSAGES.MERGE_FAILED || 'Failed to merge statement', unavailable: true },
        { status: 503 }
      );
    }

    const data = result.data;

    // The same-idea judge refused an automatic merge. Not a failure: the
    // client adds the text as a new suggestion instead.
    if (result.status === STATUS_CONFLICT && data.notSameIdea) {
      logger.info('[Merge] Auto-merge refused: not the same idea', {
        questionId,
        targetStatementId,
        verdict: data.verdict,
      });

      return NextResponse.json(
        { error: data.error, notSameIdea: true, verdict: data.verdict },
        { status: STATUS_CONFLICT }
      );
    }

    // Pass through the response
    if (!result.ok) {
      logger.error('[Merge] Cloud Function error', {
        status: result.status,
        error: data.error,
      });

      return NextResponse.json(data, { status: result.status });
    }

    await releaseTestParticipantById(surveyId, userId, questionId);

    logger.info('[Merge] Success', {
      statementId: data.statementId,
      mergedStatementId: data.mergedStatementId,
      newTitle: data.newTitle?.substring(0, 50),
    });

    return NextResponse.json({
      success: true,
      action: 'merged' as const,
      statementId: data.statementId,
      mergedStatementId: data.mergedStatementId,
      newTitle: data.newTitle,
    });
  } catch (error) {
    // Use parsedBody from top level (already parsed before try block might fail)
    const { targetStatementId } = parsedBody;

    logError(error, {
      operation: 'api.merge',
      userId,
      metadata: { questionId, targetStatementId, endpoint: process.env.MERGE_STATEMENTS_ENDPOINT },
    });

    return NextResponse.json(
      {
        error: ERROR_MESSAGES.MERGE_FAILED || 'Failed to merge statement',
        message: error instanceof Error ? error.message : ERROR_MESSAGES.GENERIC,
      },
      { status: 500 }
    );
  }
}
