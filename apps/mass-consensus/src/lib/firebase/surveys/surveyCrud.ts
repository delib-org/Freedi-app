import {
  Statement,
  Collections,
} from '@freedi/shared-types';
import { FieldValue } from 'firebase-admin/firestore';
import { getFirestoreAdmin } from '../admin';
import {
  Survey,
  SurveyWithQuestions,
  CreateSurveyRequest,
  UpdateSurveyRequest,
  DEFAULT_SURVEY_SETTINGS,
  SurveyStatus,
} from '@/types/survey';
import { logger } from '@/lib/utils/logger';
import { SURVEYS_COLLECTION, generateSurveyId } from './surveyHelpers';
import { cascadeSynthesisToggle } from '../synthesis/cascadeSynthesisToggle';
import { cascadeMinResponseWords } from './cascadeMinResponseWords';
import { cascadeRatingMode } from './cascadeRatingMode';
import { cascadeAutoAiHandling } from './cascadeAutoAiHandling';
import { cascadeTargetPopulation } from './cascadeTargetPopulation';
import { normalizeTargetPopulation } from './normalizeTargetPopulation';
import { deleteSurveyAdminRecords } from './surveyAdmins';
import { sanitizeRemovedQuestionIds } from './removedQuestionIds';

/**
 * Create a new survey
 */
export async function createSurvey(
  creatorId: string,
  data: CreateSurveyRequest
): Promise<Survey> {
  const db = getFirestoreAdmin();
  const now = Date.now();

  const survey: Survey = {
    surveyId: generateSurveyId(),
    title: data.title,
    description: data.description || '',
    creatorId,
    questionIds: data.questionIds || [],
    settings: normalizeTargetPopulation({
      ...DEFAULT_SURVEY_SETTINGS,
      ...data.settings,
    }),
    questionSettings: data.questionSettings || {},
    status: SurveyStatus.draft,
    createdAt: now,
    lastUpdate: now,
  };

  // Only add optional fields if they have values (Firestore doesn't accept undefined)
  const removedIdsOnCreate = sanitizeRemovedQuestionIds(data.removedQuestionIds);
  if (removedIdsOnCreate && removedIdsOnCreate.length > 0) {
    survey.removedQuestionIds = removedIdsOnCreate;
  }
  if (data.defaultLanguage !== undefined) {
    survey.defaultLanguage = data.defaultLanguage;
  }
  if (data.forceLanguage !== undefined) {
    survey.forceLanguage = data.forceLanguage;
  }
  if (data.demographicPages !== undefined && data.demographicPages.length > 0) {
    survey.demographicPages = data.demographicPages;
  }
  if (data.explanationPages !== undefined && data.explanationPages.length > 0) {
    survey.explanationPages = data.explanationPages;
  }
  if (data.showEmailSignup !== undefined) {
    survey.showEmailSignup = data.showEmailSignup;
  }
  if (data.customEmailTitle !== undefined) {
    survey.customEmailTitle = data.customEmailTitle;
  }
  if (data.customEmailDescription !== undefined) {
    survey.customEmailDescription = data.customEmailDescription;
  }
  if (data.showAllSolutionsLink !== undefined) {
    survey.showAllSolutionsLink = data.showAllSolutionsLink;
  }
  if (data.allSolutionsLinkLabel !== undefined) {
    survey.allSolutionsLinkLabel = data.allSolutionsLinkLabel;
  }
  if (data.completionMessage) {
    survey.completionMessage = data.completionMessage;
  }
  if (data.parentStatementId) {
    survey.parentStatementId = data.parentStatementId;
  }

  await db.collection(SURVEYS_COLLECTION).doc(survey.surveyId).set(survey);

  // A survey set up from WizCol Studio (parentStatementId = the Studio top
  // question) is the canonical entry point for its questions: stamp the survey
  // id on each question so Studio's share / admin links point at the survey.
  if (data.parentStatementId && survey.questionIds.length > 0) {
    try {
      const batch = db.batch();
      survey.questionIds.forEach((questionId) => {
        batch.update(db.collection(Collections.statements).doc(questionId), {
          'questionSettings.massConsensusSurveyId': survey.surveyId,
          lastUpdate: now,
        });
      });
      await batch.commit();
    } catch (error) {
      logger.error('[createSurvey] failed to stamp massConsensusSurveyId:', survey.surveyId, error);
    }
  }

  logger.info('[createSurvey] Created survey:', survey.surveyId,
    'questionSettings:', JSON.stringify(survey.questionSettings),
    'explanationPages:', survey.explanationPages?.length || 0,
    'demographicPages:', survey.demographicPages?.length || 0
  );

  // Cascade liveSynthEnabled to any questions attached at creation time.
  try {
    await cascadeSynthesisToggle(survey);
  } catch (error) {
    logger.error('[createSurvey] cascadeSynthesisToggle failed:', survey.surveyId, error);
  }

  // Same for auto-split / auto-merge, so a question opened outside the survey
  // already knows how its admin wants submissions handled.
  try {
    await cascadeAutoAiHandling(survey);
  } catch (error) {
    logger.error('[createSurvey] cascadeAutoAiHandling failed:', survey.surveyId, error);
  }

  // The number of stakeholders typed in the create form reaches the questions
  // that do not declare their own.
  if (survey.settings.targetPopulation !== undefined) {
    try {
      await cascadeTargetPopulation({
        survey,
        questionIds: survey.questionIds,
        change: { previous: undefined, next: survey.settings.targetPopulation },
        addedQuestionIds: survey.questionIds,
      });
    } catch (error) {
      logger.error('[createSurvey] cascadeTargetPopulation failed:', survey.surveyId, error);
    }
  }

  // And for the rating scale: one chosen in the create form has to reach the
  // question Statement now, not on the first later edit.
  try {
    await cascadeRatingMode(survey);
  } catch (error) {
    logger.error('[createSurvey] cascadeRatingMode failed:', survey.surveyId, error);
  }

  return survey;
}

/**
 * Get a survey by ID
 */
export async function getSurveyById(surveyId: string): Promise<Survey | null> {
  const db = getFirestoreAdmin();

  const doc = await db.collection(SURVEYS_COLLECTION).doc(surveyId).get();

  if (!doc.exists) {
    logger.info('[getSurveyById] Survey not found:', surveyId);

    return null;
  }

  return doc.data() as Survey;
}

/**
 * Get a survey with populated question data
 */
export async function getSurveyWithQuestions(
  surveyId: string
): Promise<SurveyWithQuestions | null> {
  const db = getFirestoreAdmin();

  const survey = await getSurveyById(surveyId);
  if (!survey) {
    return null;
  }

  // Fetch all questions in parallel (deduplicate IDs)
  const uniqueQuestionIds = [...new Set(survey.questionIds)];
  const questionPromises = uniqueQuestionIds.map(async (questionId) => {
    const doc = await db.collection(Collections.statements).doc(questionId).get();

    return doc.exists ? (doc.data() as Statement) : null;
  });

  const questionsResults = await Promise.all(questionPromises);
  const questions = questionsResults.filter((q): q is Statement => q !== null);

  logger.info('[getSurveyWithQuestions] Loaded', questions.length, 'questions for survey:', surveyId);

  return {
    ...survey,
    questions,
  };
}

/**
 * Update a survey
 */
/** The saved survey, plus how many questions N could not be set on (not stored). */
export type UpdatedSurvey = Survey & { targetPopulationSkipped?: number };

export async function updateSurvey(
  surveyId: string,
  data: UpdateSurveyRequest
): Promise<UpdatedSurvey | null> {
  const db = getFirestoreAdmin();

  const survey = await getSurveyById(surveyId);
  if (!survey) {
    return null;
  }

  const updates: Partial<Survey> = {
    lastUpdate: Date.now(),
  };

  if (data.title !== undefined) updates.title = data.title;
  if (data.description !== undefined) updates.description = data.description;
  if (data.questionIds !== undefined) updates.questionIds = data.questionIds;
  if (data.status !== undefined) updates.status = data.status as SurveyStatus;
  if (data.settings !== undefined) {
    updates.settings = normalizeTargetPopulation({
      ...survey.settings,
      ...data.settings,
    });
  }
  if (data.questionSettings !== undefined) {
    updates.questionSettings = {
      ...(survey.questionSettings || {}),
      ...data.questionSettings,
    };
  }
  const removedIdsOnUpdate = sanitizeRemovedQuestionIds(data.removedQuestionIds);
  if (removedIdsOnUpdate !== undefined) {
    updates.removedQuestionIds = removedIdsOnUpdate;
  }
  if (data.defaultLanguage !== undefined) {
    updates.defaultLanguage = data.defaultLanguage;
  }
  if (data.forceLanguage !== undefined) {
    updates.forceLanguage = data.forceLanguage;
  }
  if (data.demographicPages !== undefined) {
    updates.demographicPages = data.demographicPages;
  }
  if (data.explanationPages !== undefined) {
    updates.explanationPages = data.explanationPages;
  }
  if (data.parentStatementId !== undefined) {
    updates.parentStatementId = data.parentStatementId;
  }
  if (data.isTestMode !== undefined) {
    updates.isTestMode = data.isTestMode;
  }
  if (typeof data.liveSince === 'number') {
    updates.liveSince = data.liveSince;
  }
  if (data.showIntro !== undefined) {
    updates.showIntro = data.showIntro;
  }
  if (data.customIntroText !== undefined) {
    updates.customIntroText = data.customIntroText;
  }
  if (data.showOpeningSlide !== undefined) {
    updates.showOpeningSlide = data.showOpeningSlide;
  }
  if (data.openingSlideContent !== undefined) {
    updates.openingSlideContent = data.openingSlideContent;
  }
  if (data.logos !== undefined) {
    updates.logos = data.logos;
  }
  if (data.showEmailSignup !== undefined) {
    updates.showEmailSignup = data.showEmailSignup;
  }
  if (data.customEmailTitle !== undefined) {
    updates.customEmailTitle = data.customEmailTitle;
  }
  if (data.customEmailDescription !== undefined) {
    updates.customEmailDescription = data.customEmailDescription;
  }
  if (data.showAllSolutionsLink !== undefined) {
    updates.showAllSolutionsLink = data.showAllSolutionsLink;
  }
  if (data.allSolutionsLinkLabel !== undefined) {
    updates.allSolutionsLinkLabel = data.allSolutionsLinkLabel;
  }
  if (data.completionMessage) {
    updates.completionMessage = data.completionMessage;
  }
  // null = the admin removed the message; drop the field rather than store null
  const removeCompletionMessage = data.completionMessage === null;
  const removeLiveSince = data.liveSince === null;

  await db.collection(SURVEYS_COLLECTION).doc(surveyId).update({
    ...updates,
    ...(removeCompletionMessage && { completionMessage: FieldValue.delete() }),
    ...(removeLiveSince && { liveSince: FieldValue.delete() }),
  });

  logger.info('[updateSurvey] Updated survey:', surveyId, 'with updates:', JSON.stringify(updates));

  const merged: Survey = {
    ...survey,
    ...updates,
  };
  if (removeCompletionMessage) delete merged.completionMessage;
  if (removeLiveSince) delete merged.liveSince;

  // Cascade liveSynthEnabled whenever survey settings, per-question settings,
  // or the questionIds set changed. The cascade itself is idempotent and only
  // writes when the resolved value differs from what's stored.
  const synthesisRelevantChange =
    data.settings !== undefined ||
    data.questionSettings !== undefined ||
    data.questionIds !== undefined;

  if (synthesisRelevantChange) {
    try {
      await cascadeSynthesisToggle(merged);
    } catch (error) {
      logger.error('[updateSurvey] cascadeSynthesisToggle failed:', surveyId, error);
    }

    // Mirror the effective auto-split / auto-merge settings onto each question
    // Statement. These live at survey level as well as per question, so a
    // change to either set of settings can change what a question resolves to.
    try {
      await cascadeAutoAiHandling(merged);
    } catch (error) {
      logger.error('[updateSurvey] cascadeAutoAiHandling failed:', surveyId, error);
    }
  }

  // Number of stakeholders: copy it onto the questions (see the cascade's table).
  const populationChange = {
    previous: survey.settings.targetPopulation,
    next: merged.settings.targetPopulation,
  };
  const previousQuestionIds = new Set(survey.questionIds);
  const addedQuestionIds = data.questionIds
    ? data.questionIds.filter((id) => !previousQuestionIds.has(id))
    : [];
  const populationChanged = populationChange.previous !== populationChange.next;
  let targetPopulationSkipped = 0;
  if (populationChanged || addedQuestionIds.length > 0) {
    try {
      const cascade = await cascadeTargetPopulation({
        survey: merged,
        questionIds: merged.questionIds,
        change: populationChange,
        addedQuestionIds,
      });
      targetPopulationSkipped = cascade.refused;
    } catch (error) {
      logger.error('[updateSurvey] cascadeTargetPopulation failed:', surveyId, error);
    }
  }

  // Mirror per-question minResponseWords onto each question Statement's
  // statementSettings (the single source of truth read by the submit route and
  // the map control panel). Only needed when per-question settings or the
  // question set changed.
  if (data.questionSettings !== undefined || data.questionIds !== undefined) {
    try {
      await cascadeMinResponseWords(merged);
    } catch (error) {
      logger.error('[updateSurvey] cascadeMinResponseWords failed:', surveyId, error);
    }

    // Mirror per-question ratingMode onto each question Statement's
    // statementSettings.ratingMode (cross-app evaluation-mode source of truth).
    try {
      await cascadeRatingMode(merged);
    } catch (error) {
      logger.error('[updateSurvey] cascadeRatingMode failed:', surveyId, error);
    }
  }

  return targetPopulationSkipped > 0 ? { ...merged, targetPopulationSkipped } : merged;
}

/**
 * Delete a survey
 */
export async function deleteSurvey(surveyId: string): Promise<boolean> {
  const db = getFirestoreAdmin();

  try {
    await db.collection(SURVEYS_COLLECTION).doc(surveyId).delete();

    // Drop the co-admin roster too, so a deleted survey leaves no dangling
    // grants that would resurface if the id were ever reused.
    try {
      await deleteSurveyAdminRecords(surveyId);
    } catch (error) {
      logger.error('[deleteSurvey] Failed to clear admin records:', surveyId, error);
    }

    logger.info('[deleteSurvey] Deleted survey:', surveyId);

    return true;
  } catch (error) {
    logger.error('[deleteSurvey] Error deleting survey:', surveyId, error);

    return false;
  }
}

/**
 * Get all surveys created by a user
 * REQUIRES Firestore composite index: creatorId + createdAt (desc)
 */
export async function getSurveysByCreator(creatorId: string): Promise<Survey[]> {
  const db = getFirestoreAdmin();

  const snapshot = await db
    .collection(SURVEYS_COLLECTION)
    .where('creatorId', '==', creatorId)
    .orderBy('createdAt', 'desc')
    .get();

  const surveys = snapshot.docs.map((doc) => doc.data() as Survey);
  logger.info('[getSurveysByCreator] Found', surveys.length, 'surveys for creator:', creatorId);

  return surveys;
}

/**
 * Add a question to a survey
 */
export async function addQuestionToSurvey(
  surveyId: string,
  questionId: string
): Promise<Survey | null> {
  const survey = await getSurveyById(surveyId);
  if (!survey) {
    return null;
  }

  // Don't add duplicate
  if (survey.questionIds.includes(questionId)) {
    logger.info('[addQuestionToSurvey] Question already in survey:', questionId);

    return survey;
  }

  const updatedQuestionIds = [...survey.questionIds, questionId];

  return updateSurvey(surveyId, { questionIds: updatedQuestionIds });
}

/**
 * Remove a question from a survey
 */
export async function removeQuestionFromSurvey(
  surveyId: string,
  questionId: string
): Promise<Survey | null> {
  const survey = await getSurveyById(surveyId);
  if (!survey) {
    return null;
  }

  const updatedQuestionIds = survey.questionIds.filter((id) => id !== questionId);

  return updateSurvey(surveyId, { questionIds: updatedQuestionIds });
}

/**
 * Reorder questions in a survey
 */
export async function reorderSurveyQuestions(
  surveyId: string,
  newOrder: string[]
): Promise<Survey | null> {
  return updateSurvey(surveyId, { questionIds: newOrder });
}

/**
 * Change survey status (draft -> active -> closed)
 */
export async function changeSurveyStatus(
  surveyId: string,
  newStatus: SurveyStatus
): Promise<Survey | null> {
  return updateSurvey(surveyId, { status: newStatus });
}
