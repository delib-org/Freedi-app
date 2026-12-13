import { Collections } from '@freedi/shared-types';
import { FieldValue, type DocumentReference } from 'firebase-admin/firestore';
import type { Survey } from '@/types/survey';
import { logError } from '@/lib/utils/errorHandling';
import { getFirestoreAdmin } from '../admin';
import { userEvaluationDocId } from '../evaluations/evaluationWrites';
import { getSurveyById } from './surveyCrud';
import {
  DEMOGRAPHIC_ANSWERS_COLLECTION,
  SURVEY_PROGRESS_COLLECTION,
  generateProgressId,
  getStatementIdForSurvey,
} from './surveyHelpers';

/**
 * A participant who took part while test mode was on starts to count as real
 * once they rate or answer after test mode was turned off. Their own test
 * flags are removed (for the survey, and for the question they just acted on);
 * everyone who never came back stays test data.
 *
 * `isTestMode` is only ever written by the admin toggle, so an explicit
 * `false` means a test period ended. Surveys never in test mode hold
 * `undefined` and cost no extra read here.
 *
 * Never throws: the rating or answer that triggered it is already saved.
 */
export async function releaseTestParticipant(
  survey: Survey,
  userId: string,
  questionId: string
): Promise<void> {
  if (survey.isTestMode !== false) return;
  if (!survey.questionIds.includes(questionId)) return;

  try {
    const db = getFirestoreAdmin();
    const progressRef = db
      .collection(SURVEY_PROGRESS_COLLECTION)
      .doc(generateProgressId(survey.surveyId, userId));
    const progressDoc = await progressRef.get();
    if (progressDoc.data()?.isTestData !== true) return;

    const [ratedMirror, answers] = await Promise.all([
      db
        .collection(Collections.userEvaluations)
        .doc(userEvaluationDocId(userId, questionId))
        .get(),
      db
        .collection(DEMOGRAPHIC_ANSWERS_COLLECTION)
        .where('statementId', '==', getStatementIdForSurvey(survey))
        .where('userId', '==', userId)
        .get(),
    ]);

    const flaggedRefs: DocumentReference[] = [ratedMirror, ...answers.docs]
      .filter((doc) => doc.data()?.isTestData === true)
      .map((doc) => doc.ref);

    const batch = db.batch();
    for (const ref of [progressRef, ...flaggedRefs]) {
      batch.update(ref, {
        isTestData: FieldValue.delete(),
        markedAsTestAt: FieldValue.delete(),
      });
    }
    await batch.commit();
  } catch (error) {
    logError(error, {
      operation: 'surveys.releaseTestParticipant',
      userId,
      questionId,
      metadata: { surveyId: survey.surveyId },
    });
  }
}

/** Same, for routes that only have the survey id the client sent (if any). */
export async function releaseTestParticipantById(
  surveyId: unknown,
  userId: string,
  questionId: string
): Promise<void> {
  if (typeof surveyId !== 'string' || !surveyId) return;

  try {
    const survey = await getSurveyById(surveyId);
    if (survey) await releaseTestParticipant(survey, userId, questionId);
  } catch (error) {
    logError(error, {
      operation: 'surveys.releaseTestParticipantById',
      userId,
      questionId,
      metadata: { surveyId },
    });
  }
}
