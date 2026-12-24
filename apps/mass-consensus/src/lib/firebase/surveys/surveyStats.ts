import { getFirestoreAdmin } from '../admin';
import { SURVEY_PROGRESS_COLLECTION } from './surveyHelpers';
import { Collections } from '@freedi/shared-types';
import type { Survey } from '@/types/survey';

export interface SurveyStatsOptions {
  /** Include test data in stats (default: false) */
  includeTestData?: boolean;
}

export interface QuestionFunnelItem {
  questionId: string;
  questionText: string;
  usersEvaluated: number;
  /** Percentage of entrants who evaluated at least one option for this question */
  percentage: number;
}

export interface SurveyStatsResult {
  responseCount: number;
  completionCount: number;
  completionRate: number;
  /** Unique users who entered the survey, including those who never advanced in the flow */
  enteredCount?: number;
  /** Test response count (only returned if test data exists) */
  testResponseCount?: number;
  /** Test completion count (only returned if test data exists) */
  testCompletionCount?: number;
  /** Per-question evaluation funnel (only returned when questionIds provided) */
  questionFunnel?: QuestionFunnelItem[];
}

/**
 * Entry tracking (markSurveyEntered) creates progress docs for users who
 * merely landed on the survey. Those must not count as "responses": a
 * response means the user advanced somewhere in the flow.
 */
export function hasFlowEngagement(data: FirebaseFirestore.DocumentData): boolean {
  return (
    data.isCompleted === true ||
    (Array.isArray(data.completedQuestionIds) && data.completedQuestionIds.length > 0) ||
    (Array.isArray(data.completedDemographicPageIds) &&
      data.completedDemographicPageIds.length > 0) ||
    (typeof data.currentQuestionIndex === 'number' && data.currentQuestionIndex > 0) ||
    (typeof data.currentFlowIndex === 'number' && data.currentFlowIndex > 0) ||
    data.hasViewedOpeningSlide === true
  );
}

/** The survey fields the counts depend on. */
export type CountedSurvey = Pick<Survey, 'surveyId' | 'creatorId' | 'liveSince'>;

/**
 * The survey's creator tries the survey out; they are never one of its
 * participants, whether or not test mode was on.
 */
export function isCountedParticipant(
  userId: string | undefined,
  survey: Pick<Survey, 'creatorId'>
): boolean {
  return userId !== survey.creatorId;
}

/** A progress record of a participant who started after the pilot (`liveSince`). */
export function isCountedProgress(
  progress: { userId?: string; startedAt?: number },
  survey: Pick<Survey, 'creatorId' | 'liveSince'>
): boolean {
  if (!isCountedParticipant(progress.userId, survey)) return false;

  return survey.liveSince === undefined || (progress.startedAt ?? 0) >= survey.liveSince;
}

/**
 * Get stats for multiple surveys in a single batch query
 * Much more efficient than calling getSurveyStats for each survey individually
 */
export async function getBatchSurveyStats(
  surveys: CountedSurvey[],
  options: SurveyStatsOptions = {}
): Promise<Record<string, SurveyStatsResult>> {
  if (surveys.length === 0) return {};

  const surveyIds = surveys.map((survey) => survey.surveyId);
  const surveyById = new Map(surveys.map((survey) => [survey.surveyId, survey]));

  const { includeTestData = false } = options;
  const db = getFirestoreAdmin();
  const results: Record<string, SurveyStatsResult> = {};

  // Initialize empty results for all survey IDs
  for (const id of surveyIds) {
    results[id] = { responseCount: 0, completionCount: 0, completionRate: 0 };
  }

  // Firestore 'in' query limit is 30, so batch the queries
  const batchSize = 30;
  for (let i = 0; i < surveyIds.length; i += batchSize) {
    const batch = surveyIds.slice(i, i + batchSize);
    const progressSnapshot = await db
      .collection(SURVEY_PROGRESS_COLLECTION)
      .where('surveyId', 'in', batch)
      .get();

    // Group documents by surveyId
    for (const doc of progressSnapshot.docs) {
      const data = doc.data();
      const sid = data.surveyId as string;
      const survey = surveyById.get(sid);
      if (!survey || !isCountedProgress(data, survey)) continue;

      const isTest = data.isTestData === true;

      if (isTest && hasFlowEngagement(data)) {
        results[sid].testResponseCount = (results[sid].testResponseCount ?? 0) + 1;
      }
      if (!includeTestData && isTest) continue;

      if (hasFlowEngagement(data)) {
        results[sid].responseCount++;
      }
      if (data.isCompleted === true) {
        results[sid].completionCount++;
      }
    }
  }

  // Calculate completion rates
  for (const id of surveyIds) {
    const r = results[id];
    r.completionRate = r.responseCount > 0
      ? Math.round((r.completionCount / r.responseCount) * 100)
      : 0;
  }

  return results;
}

/**
 * Get survey statistics (response and completion counts)
 * By default, excludes test data from counts
 *
 * @param questionIds - If provided, also calculates per-question evaluation funnel
 */
export async function getSurveyStats(
  survey: CountedSurvey,
  options: SurveyStatsOptions = {},
  questionIds?: Array<{ id: string; text: string }>
): Promise<SurveyStatsResult> {
  const { includeTestData = false } = options;
  const db = getFirestoreAdmin();

  const progressSnapshot = await db
    .collection(SURVEY_PROGRESS_COLLECTION)
    .where('surveyId', '==', survey.surveyId)
    .get();

  const allDocs = progressSnapshot.docs.filter((doc) => isCountedProgress(doc.data(), survey));

  // Separate test data from live data
  const liveDocs = allDocs.filter((doc) => doc.data().isTestData !== true);
  const testDocs = allDocs.filter((doc) => doc.data().isTestData === true);

  // Calculate live data stats (entry-only docs count as entered, not responded)
  const liveEnteredCount = liveDocs.length;
  const liveResponseCount = liveDocs.filter((doc) => hasFlowEngagement(doc.data())).length;
  const liveCompletionCount = liveDocs.filter(
    (doc) => doc.data().isCompleted === true
  ).length;

  // Calculate test data stats
  const testEnteredCount = testDocs.length;
  const testResponseCount = testDocs.filter((doc) => hasFlowEngagement(doc.data())).length;
  const testCompletionCount = testDocs.filter(
    (doc) => doc.data().isCompleted === true
  ).length;

  // Determine which counts to return based on includeTestData option
  const responseCount = includeTestData
    ? liveResponseCount + testResponseCount
    : liveResponseCount;
  const completionCount = includeTestData
    ? liveCompletionCount + testCompletionCount
    : liveCompletionCount;
  const completionRate = responseCount > 0 ? (completionCount / responseCount) * 100 : 0;
  const enteredCount = includeTestData
    ? liveEnteredCount + testEnteredCount
    : liveEnteredCount;

  const result: SurveyStatsResult = {
    responseCount,
    completionCount,
    completionRate: Math.round(completionRate),
    enteredCount,
  };

  // Include test data counts if there are any
  if (testResponseCount > 0) {
    result.testResponseCount = testResponseCount;
    result.testCompletionCount = testCompletionCount;
  }

  // Per-question evaluation funnel
  if (questionIds && questionIds.length > 0 && enteredCount > 0) {
    const funnelPromises = questionIds.map(async (q) => {
      // Count how many distinct users have a UserEvaluation doc for this question
      const evalSnapshot = await db
        .collection(Collections.userEvaluations)
        .where('parentStatementId', '==', q.id)
        .select('userId', 'isTestData')
        .get();

      const usersEvaluated = evalSnapshot.docs
        .map((doc) => doc.data())
        .filter((data) => isCountedParticipant(data.userId, survey))
        .filter((data) => includeTestData || data.isTestData !== true).length;

      return {
        questionId: q.id,
        questionText: q.text,
        usersEvaluated,
        percentage: Math.round((usersEvaluated / enteredCount) * 100),
      };
    });

    result.questionFunnel = await Promise.all(funnelPromises);
  }

  return result;
}
