import { NextRequest, NextResponse } from 'next/server';
import {
  getSurveyById,
  getSurveyWithQuestions,
  updateSurvey,
  deleteSurvey,
} from '@/lib/firebase/surveys';
import { verifyToken, extractBearerToken } from '@/lib/auth/verifyAdmin';
import { denySurveyPermission, requireSurveyAccess } from '@/lib/auth/surveyAccess';
import { denyForeignParentOnEdit, denyForeignQuestionsOnEdit, isQuestionIdList } from '@/lib/auth/surveyQuestionAccess';
import { UpdateSurveyRequest } from '@/types/survey';
import { logger } from '@/lib/utils/logger';

interface RouteContext {
  params: { id: string };
}

/**
 * GET /api/surveys/[id] - Get survey by ID, for the people who run it.
 * Participants get theirs from the server-rendered /s/ pages, which hide drafts.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const surveyId = context.params.id;
    const access = await requireSurveyAccess(request, surveyId, 'view');
    if (!access.ok) return access.response;

    const includeQuestions = request.nextUrl.searchParams.get('include') === 'questions';
    const survey = includeQuestions ? await getSurveyWithQuestions(surveyId) : access.survey;

    if (!survey) {
      return NextResponse.json(
        { error: 'Survey not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(survey);
  } catch (error) {
    logger.error('[GET /api/surveys/[id]] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch survey' },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/surveys/[id] - Update survey
 */
export async function PUT(request: NextRequest, context: RouteContext) {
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

    const surveyId = context.params.id;
    const existingSurvey = await getSurveyById(surveyId);

    if (!existingSurvey) {
      return NextResponse.json(
        { error: 'Survey not found' },
        { status: 404 }
      );
    }

    // Verify the caller may reach this survey
    const denied0 = await denySurveyPermission(existingSurvey, userId, 'edit');
    if (denied0) return denied0;

    const body: UpdateSurveyRequest = await request.json();

    if (body.questionIds !== undefined) {
      const questionIds: unknown = body.questionIds;

      if (!isQuestionIdList(questionIds)) {
        return NextResponse.json(
          { error: 'questionIds must be a list of question ids' },
          { status: 400 }
        );
      }

      // Before anything is written: saving the survey cascades onto these questions
      const deniedQuestions = await denyForeignQuestionsOnEdit(existingSurvey, userId, questionIds);
      if (deniedQuestions) return deniedQuestions;
    }

    if (body.parentStatementId !== undefined) {
      const deniedParent = await denyForeignParentOnEdit(existingSurvey, userId, body.parentStatementId);
      if (deniedParent) return deniedParent;
    }

    const liveSince: unknown = body.liveSince;
    if (liveSince !== undefined && liveSince !== null && !Number.isFinite(liveSince)) {
      return NextResponse.json(
        { error: 'liveSince must be a time in milliseconds' },
        { status: 400 }
      );
    }

    const updatedSurvey = await updateSurvey(surveyId, body);

    if (!updatedSurvey) {
      return NextResponse.json(
        { error: 'Failed to update survey' },
        { status: 500 }
      );
    }

    logger.info('[PUT /api/surveys/[id]] Updated survey:', surveyId, 'questionSettings:', JSON.stringify(body.questionSettings));

    return NextResponse.json(updatedSurvey);
  } catch (error) {
    logger.error('[PUT /api/surveys/[id]] Error:', error);
    return NextResponse.json(
      { error: 'Failed to update survey' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/surveys/[id] - Delete survey
 */
export async function DELETE(request: NextRequest, context: RouteContext) {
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

    const surveyId = context.params.id;
    const existingSurvey = await getSurveyById(surveyId);

    if (!existingSurvey) {
      return NextResponse.json(
        { error: 'Survey not found' },
        { status: 404 }
      );
    }

    // Verify the caller may reach this survey
    const denied1 = await denySurveyPermission(existingSurvey, userId, 'edit');
    if (denied1) return denied1;

    const deleted = await deleteSurvey(surveyId);

    if (!deleted) {
      return NextResponse.json(
        { error: 'Failed to delete survey' },
        { status: 500 }
      );
    }

    logger.info('[DELETE /api/surveys/[id]] Deleted survey:', surveyId);

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('[DELETE /api/surveys/[id]] Error:', error);
    return NextResponse.json(
      { error: 'Failed to delete survey' },
      { status: 500 }
    );
  }
}
