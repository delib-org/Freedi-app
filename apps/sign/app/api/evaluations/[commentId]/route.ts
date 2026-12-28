import { NextRequest, NextResponse } from 'next/server';
import { denyWithoutDocumentAccess, getParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getParticipantDisplayName } from '@/lib/auth/requestIdentity';
import { denyWithoutRequiredLogin } from '@/lib/auth/documentTarget';
import { castVote, CounterChange, withdrawVote } from '@/lib/evaluations/voteStore';
import { FieldValue } from 'firebase-admin/firestore';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { getAnonymousDisplayName } from '@/lib/utils/user';
import { Collections } from '@freedi/shared-types';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { isDocumentFrozen, FROZEN_DOCUMENT_ERROR } from '@/lib/admin/documentStatus';
import { findPlace } from '@/lib/researchMode/access';
import { logger } from '@/lib/utils/logger';
import { logResearchAction } from '@/lib/utils/researchLogger';
import { ResearchAction } from '@freedi/shared-types';

interface EvaluationInput {
  evaluation: number; // -1 or 1
}

/** A comment's consensus is the plain sum of its votes (not Mean-SEM like suggestions). */
const changeCommentConsensus: CounterChange = (previous, next) => ({
  consensus: FieldValue.increment(next - previous),
  lastUpdate: Date.now(),
});

/**
 * GET /api/evaluations/[commentId]
 * Get evaluations for a comment and the current user's evaluation
 * The caller is a signed-in user or the visitor of this browser's signed cookie
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ commentId: string }> }
) {
  try {
    const { commentId } = await params;
    const effectiveId = (await getParticipantIdentity(request))?.uid ?? null;

    const db = getFirestoreAdmin();

    const [snapshot, commentSnap] = await Promise.all([
      db.collection(Collections.evaluations).where('statementId', '==', commentId).get(),
      db.collection(Collections.statements).doc(commentId).get(),
    ]);

    const denied = await denyWithoutDocumentAccess(
      db,
      (commentSnap.data()?.topParentId as string | undefined) || commentId,
      await getParticipantIdentity(request)
    );
    if (denied) return denied;

    let sumEvaluation = 0;
    let userEvaluation: number | null = null;

    snapshot.docs.forEach((doc) => {
      const evalData = doc.data();
      sumEvaluation += evalData.evaluation || 0;

      if (effectiveId && evalData.evaluatorId === effectiveId) {
        userEvaluation = evalData.evaluation;
      }
    });

    return NextResponse.json({
      sumEvaluation,
      userEvaluation,
      evaluationCount: snapshot.docs.length,
    });
  } catch (error) {
    logger.error('[Evaluations API] GET error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/evaluations/[commentId]
 * Create or update an evaluation for a comment.
 * The vote and the consensus change in one transaction.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ commentId: string }> }
) {
  try {
    const { commentId } = await params;
    const identity = await getParticipantIdentity(request);

    const body: EvaluationInput = await request.json();
    const { evaluation } = body;

    if (!identity) {
      return NextResponse.json(
        { error: 'User not authenticated' },
        { status: 401 }
      );
    }
    const effectiveId = identity.uid;

    if (evaluation !== -1 && evaluation !== 1) {
      return NextResponse.json(
        { error: 'Evaluation must be -1 or 1' },
        { status: 400 }
      );
    }

    const db = getFirestoreAdmin();

    const commentRef = await db.collection(Collections.statements).doc(commentId).get();
    if (!commentRef.exists) {
      return NextResponse.json(
        { error: 'Comment not found' },
        { status: 404 }
      );
    }

    const comment = commentRef.data();

    // Research Mode: arguments and wordings have their own routes
    if (comment?.researchValidity || (await findPlace(db, commentId))) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }

    const evalDocumentId = comment?.topParentId || commentId;
    const denied = await denyWithoutDocumentAccess(db, evalDocumentId, await getParticipantIdentity(request));
    if (denied) return denied;

    if (comment?.parentId && (await findPlace(db, comment.parentId))) {
      return NextResponse.json({ error: 'Comments are closed in Research Mode' }, { status: 403 });
    }

    if (await isUserBlocked(db, evalDocumentId, effectiveId)) {
      return NextResponse.json(
        { error: 'You are not permitted to contribute to this document' },
        { status: 403 }
      );
    }

    // Reject all interaction when an admin has frozen the document.
    if (await isDocumentFrozen(db, evalDocumentId)) {
      return NextResponse.json(
        { error: FROZEN_DOCUMENT_ERROR },
        { status: 403 }
      );
    }

    const loginDenied = await denyWithoutRequiredLogin(request, db, evalDocumentId, 'evaluate');
    if (loginDenied) return loginDenied;

    if (comment?.creatorId === effectiveId) {
      return NextResponse.json(
        { error: 'Cannot evaluate your own comment' },
        { status: 403 }
      );
    }

    const evaluationId = `${effectiveId}--${commentId}`;
    const isAnonymous = !identity.verified;
    const displayName = isAnonymous
      ? getAnonymousDisplayName(effectiveId)
      : (await getParticipantDisplayName(request)) || getAnonymousDisplayName(effectiveId);

    const evaluationData = {
      evaluationId,
      statementId: commentId,
      parentId: comment?.parentId || commentId,
      documentId: comment?.topParentId || '',
      evaluatorId: effectiveId,
      evaluation,
      updatedAt: Date.now(),
      isAnonymous,
      source: 'sign' as const,
      evaluator: {
        displayName,
        uid: effectiveId,
      },
    };

    const previous = await castVote(
      { db, evaluationId, statementId: commentId },
      evaluationData,
      changeCommentConsensus
    );

    // Research logging — check top-level document's settings
    const topDocId = comment?.topParentId || commentId;
    const topDocForResearch = await db.collection(Collections.statements).doc(topDocId).get();
    const researchEnabled = topDocForResearch.data()?.statementSettings?.enableResearchLogging === true;
    logResearchAction(effectiveId, ResearchAction.EVALUATE, researchEnabled, {
      statementId: commentId,
      topParentId: comment?.topParentId,
      newValue: String(evaluation),
      previousValue: previous === null ? undefined : String(previous),
    });

    logger.info(`[Evaluations API] ${previous === null ? 'Created' : 'Updated'} evaluation: ${evaluationId} (anonymous: ${isAnonymous})`);

    return NextResponse.json({
      success: true,
      evaluation: evaluationData,
    });
  } catch (error) {
    logger.error('[Evaluations API] POST error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/evaluations/[commentId]
 * Remove user's evaluation from a comment.
 * The vote and the consensus change in one transaction.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ commentId: string }> }
) {
  try {
    const { commentId } = await params;
    const effectiveId = (await getParticipantIdentity(request))?.uid;

    if (!effectiveId) {
      return NextResponse.json(
        { error: 'User not authenticated' },
        { status: 401 }
      );
    }

    const db = getFirestoreAdmin();
    const evaluationId = `${effectiveId}--${commentId}`;

    const evalSnap = await db.collection(Collections.evaluations).doc(evaluationId).get();
    if (!evalSnap.exists) {
      return NextResponse.json(
        { error: 'Evaluation not found' },
        { status: 404 }
      );
    }

    // Research Mode wordings have their own route
    if (await findPlace(db, commentId)) {
      return NextResponse.json({ error: 'Evaluation not found' }, { status: 404 });
    }

    const commentSnap = await db.collection(Collections.statements).doc(commentId).get();
    const parentId = commentSnap.data()?.parentId;
    if (parentId && (await findPlace(db, parentId))) {
      return NextResponse.json({ error: 'Comments are closed in Research Mode' }, { status: 403 });
    }

    const removed = await withdrawVote({ db, evaluationId, statementId: commentId }, changeCommentConsensus);
    if (removed === null) {
      return NextResponse.json(
        { error: 'Evaluation not found' },
        { status: 404 }
      );
    }

    logger.info(`[Evaluations API] Deleted evaluation: ${evaluationId}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('[Evaluations API] DELETE error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
