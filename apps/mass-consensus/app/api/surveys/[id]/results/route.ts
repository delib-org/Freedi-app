import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import {
  getSurveyById,
  getSurveyWithQuestions,
  getSurveyDemographicQuestions,
  getAllSurveyDemographicAnswers,
  getAllSurveyProgress,
  computeParticipation,
} from '@/lib/firebase/surveys';
import type { QuestionActivity } from '@/lib/firebase/surveys';
import { verifyToken, extractBearerToken } from '@/lib/auth/verifyAdmin';
import { denySurveyPermission } from '@/lib/auth/surveyAccess';
import { logger } from '@/lib/utils/logger';
import { Collections, Statement, StatementType, UserDemographicQuestion } from '@freedi/shared-types';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { isDerivedStatement } from '@/lib/utils/derivedStatements';
import { aggregateDemographicAnswers } from '@/lib/utils/demographicAggregation';

/** Stored answers carry who gave them, which the shared type leaves out. */
type DemographicAnswer = UserDemographicQuestion & { userId?: string; createdAt?: unknown };

/** Old evaluation records hold a Firestore Timestamp, newer ones milliseconds. */
function toMillis(value: unknown): number | undefined {
  if (typeof value === 'number') return value;
  if (value instanceof Timestamp) return value.toMillis();

  return undefined;
}

/**
 * Who rated and who answered under one question, with times.
 *
 * - `evaluator.uid` marks an explicit rating. The automatic +1 MC writes when
 *   someone submits their own solution only sets `evaluatorId`.
 * - AI synthesis/cluster statements are stored as options too; they are system
 *   artifacts, not submissions, so they are left out.
 */
async function getQuestionActivity(question: {
  statementId: string;
  statement: string;
}): Promise<QuestionActivity> {
  const db = getFirestoreAdmin();
  const [evaluations, options] = await Promise.all([
    db
      .collection(Collections.evaluations)
      .where('parentId', '==', question.statementId)
      .select('evaluator', 'evaluatorId', 'updatedAt')
      .get(),
    db
      .collection(Collections.statements)
      .where('parentId', '==', question.statementId)
      .where('statementType', '==', StatementType.option)
      .select(
        'creatorId',
        'createdAt',
        'isCluster',
        'derivedByPipeline',
        'integratedOptions',
        'synthesisRunId',
        'synthesisMechanism',
        'statementType'
      )
      .get(),
  ]);

  return {
    questionId: question.statementId,
    questionText: question.statement,
    ratings: evaluations.docs.map((doc) => {
      const data = doc.data();

      return {
        userId: data.evaluator?.uid ?? data.evaluatorId,
        at: toMillis(data.updatedAt),
        isExplicit: Boolean(data.evaluator?.uid),
      };
    }),
    solutions: options.docs
      .map((doc) => doc.data())
      .filter((data) => !isDerivedStatement(data as Statement))
      .map((data) => ({ userId: data.creatorId, at: toMillis(data.createdAt) })),
  };
}

/**
 * GET /api/surveys/[id]/results
 * Get survey results: questions with links and demographic aggregated data
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: surveyId } = await params;

    // Extract and verify token
    const token = extractBearerToken(request.headers.get('authorization'));
    if (!token) {
      return NextResponse.json({ error: 'Missing authorization token' }, { status: 401 });
    }

    const userId = await verifyToken(token);
    if (!userId) {
      return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
    }

    // Verify the caller may reach this survey
    const survey = await getSurveyById(surveyId);
    if (!survey) {
      return NextResponse.json({ error: 'Survey not found' }, { status: 404 });
    }

    const denied0 = await denySurveyPermission(survey, userId, 'view');
    if (denied0) return denied0;

    // Scope demographic questions to those actually referenced by this
    // survey's current demographic pages. This prevents orphan/duplicate
    // docs left over from prior saves (same statementId, different
    // userQuestionIds) from surfacing in the results view.
    const currentDemographicQuestionIds = Array.from(
      new Set(
        (survey.demographicPages || []).flatMap((page) => page.customQuestionIds || [])
      )
    );

    // Fetch questions and demographics in parallel
    const [surveyWithQuestions, demographicQuestions, allDemographicAnswers] = await Promise.all([
      getSurveyWithQuestions(surveyId),
      getSurveyDemographicQuestions(surveyId, currentDemographicQuestionIds),
      getAllSurveyDemographicAnswers(surveyId),
    ]);

    // Build question results with statement text
    const questions = (surveyWithQuestions?.questions || []).map((statement, index) => ({
      index: index + 1,
      statementId: statement.statementId,
      statement: statement.statement,
    }));

    const [questionActivity, progress] = await Promise.all([
      Promise.all(questions.map(getQuestionActivity)),
      getAllSurveyProgress(surveyId),
    ]);

    const {
      stats: participation,
      enteredIds,
      evaluatorIds,
    } = computeParticipation({
      survey,
      progress,
      demographicAnswers: allDemographicAnswers.map((a: DemographicAnswer) => ({
        userId: a.userId,
        at: toMillis(a.createdAt),
      })),
      questions: questionActivity,
    });

    // The same people as in the participation numbers
    const demographicAnswers = allDemographicAnswers.filter(
      (a: DemographicAnswer) => a.userId !== undefined && enteredIds.has(a.userId)
    );
    const evaluatorAnswers = demographicAnswers.filter(
      (a: DemographicAnswer) => a.userId !== undefined && evaluatorIds.has(a.userId)
    );

    // All respondents (everyone who answered the demographic form).
    // Exclude backfilled synthetic docs — they duplicate original pre-session-regen
    // entries (e.g. Rosh Pina Apr 15 orphans) and would inflate the "all
    // respondents" tally. They are still used for evaluator-linked demographics.
    const originalAnswers = demographicAnswers.filter(
      (a) => !(a as { backfilled?: boolean }).backfilled
    );
    const allRespondentsDemographics = aggregateDemographicAnswers(demographicQuestions, originalAnswers);

    // Only evaluators (users who actually rated options)
    const evaluatorDemographics = aggregateDemographicAnswers(demographicQuestions, evaluatorAnswers);

    return NextResponse.json({
      questions,
      demographics: allRespondentsDemographics,
      evaluatorDemographics,
      participation,
    });
  } catch (error) {
    logger.error('[GET /api/surveys/[id]/results] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch survey results' },
      { status: 500 }
    );
  }
}
