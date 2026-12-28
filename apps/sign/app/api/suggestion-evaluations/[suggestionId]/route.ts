import { NextRequest, NextResponse } from 'next/server';
import { denyWithoutDocumentAccess, getParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getParticipantId, getParticipantDisplayName } from '@/lib/auth/requestIdentity';
import { denyWithoutRequiredLogin } from '@/lib/auth/documentTarget';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { getAnonymousDisplayName } from '@/lib/utils/user';
import { Collections, calcBinaryConsensus } from '@freedi/shared-types';
import type { Statement, StatementEvaluation } from '@freedi/shared-types';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { castVote, CounterChange, withdrawVote } from '@/lib/evaluations/voteStore';
import { isDocumentFrozen, FROZEN_DOCUMENT_ERROR } from '@/lib/admin/documentStatus';
import { guardResearchWrite } from '@/lib/researchMode/access';
import { requestJob } from '@/lib/researchMode/jobs';
import { logger } from '@/lib/utils/logger';

interface EvaluationInput {
  evaluation: number; // -1 or 1
}

/**
 * Computes the diff between old and new evaluations for atomic increment updates.
 */
function computeEvalDiffs(oldEval: number, newEval: number) {
  const proDiff = (newEval > 0 ? 1 : 0) - (oldEval > 0 ? 1 : 0);
  const conDiff = (newEval < 0 ? 1 : 0) - (oldEval < 0 ? 1 : 0);
  const evalDiff = newEval - oldEval;
  const squaredDiff = newEval * newEval - oldEval * oldEval;
  const evaluatorDiff = (newEval !== 0 ? 1 : 0) - (oldEval !== 0 ? 1 : 0);

  return { proDiff, conDiff, evalDiff, squaredDiff, evaluatorDiff };
}

const NO_VOTES = {
  sumEvaluations: 0,
  numberOfEvaluators: 0,
  agreement: 0,
  sumPro: 0,
  sumCon: 0,
  numberOfProEvaluators: 0,
  numberOfConEvaluators: 0,
  sumSquaredEvaluations: 0,
  averageEvaluation: 0,
  viewed: 0,
};

/** The counters of a suggestion after one vote changed, with the consensus they give. */
const changeSuggestionCounters: CounterChange = (previous, next, statement) => {
  const diffs = computeEvalDiffs(previous, next);
  const stored = statement?.evaluation as Partial<StatementEvaluation> | undefined;
  const counters = stored && typeof stored === 'object' ? stored : {};
  const pro = Math.max(0, (counters.numberOfProEvaluators || 0) + diffs.proDiff);
  const con = Math.max(0, (counters.numberOfConEvaluators || 0) + diffs.conDiff);
  const voters = (counters.numberOfEvaluators || 0) + diffs.evaluatorDiff;
  const sum = (counters.sumEvaluations || 0) + diffs.evalDiff;
  const consensus = calcBinaryConsensus(pro, con);

  return {
    evaluation: {
      ...NO_VOTES,
      evaluationRandomNumber: Math.random(),
      ...counters,
      numberOfProEvaluators: pro,
      numberOfConEvaluators: con,
      sumEvaluations: sum,
      numberOfEvaluators: voters,
      sumSquaredEvaluations: (counters.sumSquaredEvaluations || 0) + diffs.squaredDiff,
      sumPro: (counters.sumPro || 0) + Math.max(diffs.proDiff, 0),
      sumCon: (counters.sumCon || 0) + Math.max(diffs.conDiff, 0),
      agreement: consensus,
      averageEvaluation: voters > 0 ? sum / voters : 0,
    },
    totalEvaluators: (statement?.totalEvaluators || 0) + diffs.evaluatorDiff,
    consensus,
    lastUpdate: Date.now(),
  };
};

/**
 * GET /api/suggestion-evaluations/[suggestionId]
 * Get evaluations for a suggestion and the current user's evaluation
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ suggestionId: string }> }
) {
  try {
    const { suggestionId } = await params;
    const userId = await getParticipantId(request);

    const db = getFirestoreAdmin();

    const statementSnap = await db.collection(Collections.statements).doc(suggestionId).get();
    const statementData = statementSnap.data() as Statement | undefined;

    const denied = await denyWithoutDocumentAccess(
      db,
      statementData?.topParentId || suggestionId,
      await getParticipantIdentity(request)
    );
    if (denied) return denied;

    const evaluation = statementData?.evaluation;
    const positiveEvaluations = evaluation?.numberOfProEvaluators || 0;
    const negativeEvaluations = evaluation?.numberOfConEvaluators || 0;
    const sumEvaluation = evaluation?.sumEvaluations || 0;
    const evaluationCount = evaluation?.numberOfEvaluators || 0;

    // Check if the current user has an evaluation
    let userEvaluation: number | null = null;
    if (userId) {
      const evalId = `${userId}--${suggestionId}`;
      const evalDoc = await db.collection(Collections.evaluations).doc(evalId).get();
      if (evalDoc.exists) {
        const evalData = evalDoc.data();
        userEvaluation = evalData?.evaluation ?? null;
      }
    }

    return NextResponse.json({
      sumEvaluation,
      userEvaluation,
      evaluationCount,
      positiveEvaluations,
      negativeEvaluations,
    });
  } catch (error) {
    logger.error('[Suggestion Evaluations API] GET error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/suggestion-evaluations/[suggestionId]
 * Create or update an evaluation for a suggestion.
 * The vote and the counters change in one transaction.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ suggestionId: string }> }
) {
  try {
    const { suggestionId } = await params;
    const userId = await getParticipantId(request);

    if (!userId) {
      return NextResponse.json(
        { error: 'User not authenticated' },
        { status: 401 }
      );
    }

    const body: EvaluationInput = await request.json();
    const { evaluation } = body;

    if (evaluation !== -1 && evaluation !== 1) {
      return NextResponse.json(
        { error: 'Evaluation must be -1 or 1' },
        { status: 400 }
      );
    }

    const db = getFirestoreAdmin();

    // Verify suggestion exists
    const suggestionSnap = await db.collection(Collections.statements).doc(suggestionId).get();
    if (!suggestionSnap.exists) {
      return NextResponse.json(
        { error: 'Suggestion not found' },
        { status: 404 }
      );
    }

    const suggestion = suggestionSnap.data() as Statement | undefined;

    // Research Mode: arguments have their own route, and whoever imported the
    // document may evaluate the current wording, which is not their proposal.
    if (suggestion?.researchValidity) {
      return NextResponse.json({ error: 'Suggestion not found' }, { status: 404 });
    }
    const research = await guardResearchWrite(request, db, suggestionId);
    const researchPlace = research.place;
    const isCurrentWording = researchPlace?.paragraph.statementId === suggestionId;
    if (researchPlace?.isEarlier) {
      return research.denied ?? NextResponse.json({ error: 'This wording was replaced' }, { status: 409 });
    }

    if (suggestion?.creatorId === userId && !isCurrentWording) {
      return NextResponse.json(
        { error: 'Cannot evaluate your own suggestion' },
        { status: 403 }
      );
    }

    const denied = await denyWithoutDocumentAccess(db, suggestion?.topParentId || suggestionId, await getParticipantIdentity(request));
    if (denied) return denied;

    if (research.denied) return research.denied;

    const documentId = suggestion?.topParentId || suggestionId;
    if (await isUserBlocked(db, documentId, userId)) {
      return NextResponse.json(
        { error: 'You are not permitted to contribute to this document' },
        { status: 403 }
      );
    }
    const loginDenied = await denyWithoutRequiredLogin(request, db, documentId, 'evaluate');
    if (loginDenied) return loginDenied;

    if (await isDocumentFrozen(db, documentId)) {
      return NextResponse.json(
        { error: FROZEN_DOCUMENT_ERROR },
        { status: 403 }
      );
    }

    const evaluationId = `${userId}--${suggestionId}`;
    const displayName = (await getParticipantDisplayName(request)) || getAnonymousDisplayName(userId);

    const evaluationData = {
      evaluationId,
      statementId: suggestionId,
      suggestionId,
      parentId: suggestion?.parentId || suggestionId,
      documentId: suggestion?.topParentId || '',
      evaluatorId: userId,
      evaluation,
      updatedAt: Date.now(),
      source: 'sign' as const,
      // Only evaluations cast in Research Mode count for its score
      ...(researchPlace && { isResearcher: true }),
      evaluator: {
        displayName,
        uid: userId,
      },
    };

    const previous = await castVote(
      { db, evaluationId, statementId: suggestionId },
      evaluationData,
      changeSuggestionCounters
    );
    if (researchPlace) await requestJob(db, 'wording', suggestionId);

    logger.info(`[Suggestion Evaluations API] ${previous === null ? 'Created' : 'Updated'} evaluation: ${evaluationId}`);

    return NextResponse.json({
      success: true,
      evaluation: evaluationData,
    });
  } catch (error) {
    logger.error('[Suggestion Evaluations API] POST error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/suggestion-evaluations/[suggestionId]
 * Remove user's evaluation from a suggestion.
 * The vote and the counters change in one transaction.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ suggestionId: string }> }
) {
  try {
    const { suggestionId } = await params;
    const userId = await getParticipantId(request);

    if (!userId) {
      return NextResponse.json(
        { error: 'User not authenticated' },
        { status: 401 }
      );
    }

    const db = getFirestoreAdmin();
    const evaluationId = `${userId}--${suggestionId}`;

    const evalSnap = await db.collection(Collections.evaluations).doc(evaluationId).get();
    if (!evalSnap.exists) {
      return NextResponse.json(
        { error: 'Evaluation not found' },
        { status: 404 }
      );
    }

    const research = await guardResearchWrite(request, db, suggestionId);
    if (research.denied) return research.denied;
    if (research.place?.isEarlier) {
      return NextResponse.json({ error: 'This wording was replaced' }, { status: 409 });
    }

    const removed = await withdrawVote({ db, evaluationId, statementId: suggestionId }, changeSuggestionCounters);
    if (removed === null) {
      return NextResponse.json(
        { error: 'Evaluation not found' },
        { status: 404 }
      );
    }
    if (research.place) await requestJob(db, 'wording', suggestionId);

    logger.info(`[Suggestion Evaluations API] Deleted evaluation: ${evaluationId}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('[Suggestion Evaluations API] DELETE error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
