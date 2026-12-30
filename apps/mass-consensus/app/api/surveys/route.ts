import { NextRequest, NextResponse } from 'next/server';
import {
  createSurvey,
  getSurveysByCreator,
  getBatchSurveyStats,
  getSurveysSharedWithUser,
} from '@/lib/firebase/surveys';
import { verifyToken, extractBearerToken } from '@/lib/auth/verifyAdmin';
import { denyForeignParentOnCreate, denyForeignQuestionsOnCreate, isQuestionIdList } from '@/lib/auth/surveyQuestionAccess';
import { CreateSurveyRequest } from '@/types/survey';
import { checkRateLimit, RATE_LIMITS } from '@/lib/utils/rateLimit';
import { logger } from '@/lib/utils/logger';

/**
 * GET /api/surveys - List surveys for the authenticated user
 */
export async function GET(request: NextRequest) {
  // Rate limit check for admin endpoints
  const rateLimitResponse = checkRateLimit(request, RATE_LIMITS.ADMIN);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  try {
    const token = extractBearerToken(request.headers.get('Authorization'));

    if (!token) {
      return NextResponse.json(
        { error: 'Authorization required' },
        { status: 401 }
      );
    }

    const userId = await verifyToken(token);

    if (!userId) {
      return NextResponse.json(
        { error: 'Invalid or expired token' },
        { status: 401 }
      );
    }

    // A user's surveys are the ones they created plus the ones they were
    // invited to co-administer.
    const [ownSurveys, shared] = await Promise.all([
      getSurveysByCreator(userId),
      getSurveysSharedWithUser(userId),
    ]);

    const byId = new Map(ownSurveys.map((survey) => [survey.surveyId, survey]));
    shared.surveys.forEach((survey) => {
      if (!byId.has(survey.surveyId)) {
        byId.set(survey.surveyId, survey);
      }
    });

    const surveys = Array.from(byId.values()).sort(
      (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
    );

    // Batch-fetch stats for all surveys in a single query (avoids N+1 problem)
    const stats = await getBatchSurveyStats(surveys);

    return NextResponse.json({
      surveys,
      stats,
      total: surveys.length,
      // Role the caller holds on each survey they did not create, so the list
      // can badge shared surveys and hide actions they cannot take.
      sharedRoles: shared.rolesBySurveyId,
    });
  } catch (error) {
    logger.error('[GET /api/surveys] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch surveys' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/surveys - Create a new survey
 */
export async function POST(request: NextRequest) {
  // Rate limit check for admin write operations
  const rateLimitResponse = checkRateLimit(request, RATE_LIMITS.ADMIN);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  try {
    const token = extractBearerToken(request.headers.get('Authorization'));

    if (!token) {
      return NextResponse.json(
        { error: 'Authorization required' },
        { status: 401 }
      );
    }

    const userId = await verifyToken(token);

    if (!userId) {
      return NextResponse.json(
        { error: 'Invalid or expired token' },
        { status: 401 }
      );
    }

    const body: CreateSurveyRequest = await request.json();

    // Validate required fields
    if (!body.title || body.title.trim().length === 0) {
      return NextResponse.json(
        { error: 'Title is required' },
        { status: 400 }
      );
    }

    const questionIds: unknown = body.questionIds ?? [];

    if (!isQuestionIdList(questionIds)) {
      return NextResponse.json(
        { error: 'questionIds must be a list of question ids' },
        { status: 400 }
      );
    }

    // Before anything is written: creating the survey cascades onto these questions
    const deniedQuestions = await denyForeignQuestionsOnCreate(userId, questionIds);
    if (deniedQuestions) return deniedQuestions;
    const deniedParent = await denyForeignParentOnCreate(userId, body.parentStatementId);
    if (deniedParent) return deniedParent;

    const survey = await createSurvey(userId, {
      title: body.title.trim(),
      description: body.description?.trim(),
      questionIds,
      settings: body.settings,
      questionSettings: body.questionSettings,
      removedQuestionIds: body.removedQuestionIds,
      defaultLanguage: body.defaultLanguage,
      forceLanguage: body.forceLanguage,
      demographicPages: body.demographicPages,
      explanationPages: body.explanationPages,
      showAllSolutionsLink: body.showAllSolutionsLink,
      allSolutionsLinkLabel: body.allSolutionsLinkLabel,
      completionMessage: body.completionMessage,
      parentStatementId: body.parentStatementId,
    });

    logger.info('[POST /api/surveys] Created survey:', survey.surveyId, 'questionSettings:', JSON.stringify(body.questionSettings));

    return NextResponse.json(survey, { status: 201 });
  } catch (error) {
    logger.error('[POST /api/surveys] Error:', error);
    return NextResponse.json(
      { error: 'Failed to create survey' },
      { status: 500 }
    );
  }
}
