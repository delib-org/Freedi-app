import { NextRequest, NextResponse } from 'next/server';
import { unauthorizedResponse, verifyParticipant } from '@/lib/auth/requestIdentity';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { Collections, MEANINGLESS_CATEGORY, StatementType, createStatementObject, SourceApp } from '@freedi/shared-types';
import { logError } from '@/lib/utils/errorHandling';
import { isMeaningless } from '@/lib/ai/meaningCheck';
import { AI_UID_RATE_LIMIT, checkVerifiedUidLimit } from '@/lib/utils/verifiedUidRateLimit';
import { COMMENT } from '@/constants/common';

/**
 * POST /api/comments/submit
 * Submit a comment on a suggestion using Firebase Admin SDK.
 * Works for both authenticated and anonymous users.
 */
export async function POST(request: NextRequest) {
  try {
    const participant = await verifyParticipant(request);
    if (!participant) {
      return unauthorizedResponse();
    }

    const { userId, displayName } = participant;
    const {
      commentText,
      suggestionId,
      topParentId,
      reasoning,
    } = await request.json();

    // Validate
    const trimmedText = (commentText || '').trim();

    if (trimmedText.length < COMMENT.MIN_LENGTH) {
      return NextResponse.json(
        { error: `Comment must be at least ${COMMENT.MIN_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (trimmedText.length > COMMENT.MAX_LENGTH) {
      return NextResponse.json(
        { error: `Comment must be at most ${COMMENT.MAX_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (!suggestionId) {
      return NextResponse.json(
        { error: 'suggestionId is required' },
        { status: 400 }
      );
    }

    // Cost guard: the check below is an AI call.
    const uidLimit = await checkVerifiedUidLimit(userId, AI_UID_RATE_LIMIT.submitComment);
    if (uidLimit) {
      return uidLimit;
    }

    if (await isMeaningless(trimmedText, userId)) {
      return NextResponse.json(
        { error: 'Comment has no understandable meaning', category: MEANINGLESS_CATEGORY },
        { status: 400 }
      );
    }

    const db = getFirestoreAdmin();
    const statementId = `comment_${userId}_${Date.now()}`;

    const suggestionSnap = await db.collection(Collections.statements).doc(suggestionId).get();

    const comment = createStatementObject({
      statementId,
      statement: trimmedText,
      statementType: StatementType.comment,
      parentId: suggestionId,
      parentAccessScope: suggestionSnap.data()?.accessScope,
      topParentId: topParentId || suggestionId,
      creatorId: userId,
      creator: {
        displayName,
        uid: userId,
      },
      sourceApp: SourceApp.MASS_CONSENSUS,
      ...(reasoning && reasoning !== trimmedText ? { reasoning } : {}),
    });

    if (!comment) {
      return NextResponse.json(
        { error: 'Failed to create comment object' },
        { status: 500 }
      );
    }

    await db.collection(Collections.statements).doc(statementId).set(comment);

    console.info('[POST /api/comments/submit] Comment saved:', {
      statementId,
      parentId: suggestionId,
      userId,
    });

    return NextResponse.json({ statementId });
  } catch (error) {
    logError(error, {
      operation: 'api.submitComment',
      metadata: { url: request.url },
    });

    return NextResponse.json(
      { error: 'Failed to submit comment' },
      { status: 500 }
    );
  }
}
