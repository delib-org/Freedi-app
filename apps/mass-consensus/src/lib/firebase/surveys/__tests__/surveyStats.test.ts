/**
 * Survey Stats Tests - entry tracking semantics
 * Entry-only progress docs (created when a user merely lands on the survey)
 * must count as "entered" but not as "responses", so completion rates and
 * the admin funnel are not diluted by bounced visitors.
 */

const mockGet = jest.fn();
const mockWhere = jest.fn().mockReturnValue({ get: mockGet });
const mockCollection = jest.fn().mockReturnValue({ where: mockWhere });

jest.mock('@/lib/firebase/admin', () => ({
  getFirestoreAdmin: () => ({
    collection: mockCollection,
  }),
}));

jest.mock('@/lib/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
  },
}));

import { getBatchSurveyStats, getSurveyStats } from '../surveyStats';

const SURVEY = { surveyId: 's1', creatorId: 'maker' };

interface ProgressDocData {
  surveyId: string;
  userId: string;
  currentQuestionIndex?: number;
  completedQuestionIds?: string[];
  isCompleted?: boolean;
  isTestData?: boolean;
  hasViewedOpeningSlide?: boolean;
  enteredAt?: number;
  startedAt?: number;
}

function makeDoc(data: ProgressDocData) {
  return { data: () => data };
}

function mockProgressDocs(docs: ProgressDocData[]) {
  mockGet.mockResolvedValue({ docs: docs.map(makeDoc) });
}

describe('getSurveyStats - entry tracking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('counts entry-only docs as entered but not as responses', async () => {
    mockProgressDocs([
      // Entry-only (bounced): landed via /enter, never advanced
      { surveyId: 's1', userId: 'u1', currentQuestionIndex: 0, completedQuestionIds: [], enteredAt: 1 },
      // Engaged: completed a question
      { surveyId: 's1', userId: 'u2', completedQuestionIds: ['q1'] },
      // Engaged + completed
      { surveyId: 's1', userId: 'u3', completedQuestionIds: ['q1'], isCompleted: true },
    ]);

    const stats = await getSurveyStats(SURVEY);

    expect(stats.enteredCount).toBe(3);
    expect(stats.responseCount).toBe(2);
    expect(stats.completionCount).toBe(1);
    expect(stats.completionRate).toBe(50);
  });

  it('treats opening-slide viewers and flow progress as responses', async () => {
    mockProgressDocs([
      { surveyId: 's1', userId: 'u1', hasViewedOpeningSlide: true },
      { surveyId: 's1', userId: 'u2', currentQuestionIndex: 2 },
    ]);

    const stats = await getSurveyStats(SURVEY);

    expect(stats.responseCount).toBe(2);
  });

  it('excludes test data unless requested', async () => {
    mockProgressDocs([
      { surveyId: 's1', userId: 'u1', completedQuestionIds: ['q1'], isTestData: true, isCompleted: true },
      { surveyId: 's1', userId: 'u2', completedQuestionIds: ['q1'] },
      { surveyId: 's1', userId: 'u3', enteredAt: 1, isTestData: true },
    ]);

    const liveStats = await getSurveyStats(SURVEY);
    expect(liveStats.enteredCount).toBe(1);
    expect(liveStats.responseCount).toBe(1);
    expect(liveStats.completionCount).toBe(0);

    const allStats = await getSurveyStats(SURVEY, { includeTestData: true });
    expect(allStats.enteredCount).toBe(3);
    expect(allStats.responseCount).toBe(2);
    expect(allStats.completionCount).toBe(1);
  });
});

describe('getBatchSurveyStats - test data', () => {
  it('reports test responses next to the real count instead of hiding them', async () => {
    mockProgressDocs([
      { surveyId: 's1', userId: 'u1', completedQuestionIds: ['q1'] },
      { surveyId: 's1', userId: 'u2', completedQuestionIds: ['q1'], isTestData: true },
      { surveyId: 's1', userId: 'u3', isCompleted: true, isTestData: true },
      // Landed in test mode but never did anything
      { surveyId: 's1', userId: 'u4', currentQuestionIndex: 0, isTestData: true },
    ]);

    const { s1 } = await getBatchSurveyStats([SURVEY]);

    expect(s1).toEqual({
      responseCount: 1,
      completionCount: 0,
      completionRate: 0,
      testResponseCount: 2,
    });
  });
});

describe('the survey creator', () => {
  const docs: ProgressDocData[] = [
    { surveyId: 's1', userId: 'maker', completedQuestionIds: ['q1'], isCompleted: true },
    { surveyId: 's1', userId: 'u1', completedQuestionIds: ['q1'] },
    { surveyId: 's1', userId: 'u2', completedQuestionIds: [], enteredAt: 1 },
  ];

  it('is not counted in the survey list', async () => {
    mockProgressDocs(docs);

    const { s1 } = await getBatchSurveyStats([SURVEY]);

    expect(s1).toEqual({ responseCount: 1, completionCount: 0, completionRate: 0 });
  });

  it('is not counted in the status tab, whose funnel is measured from everyone who entered', async () => {
    mockProgressDocs(docs);
    mockWhere.mockReturnValueOnce({ get: mockGet }).mockReturnValueOnce({
      select: () => ({
        get: async () => ({ docs: [{ userId: 'maker' }, { userId: 'u1' }].map((d) => ({ data: () => d })) }),
      }),
    });

    const stats = await getSurveyStats(SURVEY, {}, [{ id: 'q1', text: 'Q' }]);

    expect(stats).toMatchObject({ enteredCount: 2, responseCount: 1, completionCount: 0 });
    expect(stats.questionFunnel).toEqual([
      { questionId: 'q1', questionText: 'Q', usersEvaluated: 1, percentage: 50 },
    ]);
  });
});

describe('the pilot', () => {
  it('is not counted once the survey has a liveSince', async () => {
    mockProgressDocs([
      { surveyId: 's1', userId: 'pilot', completedQuestionIds: ['q1'], startedAt: 99 },
      { surveyId: 's1', userId: 'resident', completedQuestionIds: ['q1'], startedAt: 100 },
    ]);
    const survey = { ...SURVEY, liveSince: 100 };

    expect(await getSurveyStats(survey)).toMatchObject({ enteredCount: 1, responseCount: 1 });
    expect((await getBatchSurveyStats([survey])).s1.responseCount).toBe(1);
  });
});
