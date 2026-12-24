jest.mock('@/lib/firebase/admin', () => ({ getFirestoreAdmin: jest.fn() }));

import { computeParticipation, type ParticipationInput } from '../surveyParticipation';

const LIVE = 1000;

function input(overrides: Partial<ParticipationInput> = {}): ParticipationInput {
  return {
    survey: { creatorId: 'maker' },
    progress: [
      { userId: 'pilot', startedAt: 500, isCompleted: true },
      { userId: 'rater', startedAt: 1100, isCompleted: true },
      { userId: 'writer', startedAt: 1200 },
      { userId: 'visitor', startedAt: 1300 },
      { userId: 'maker', startedAt: 1400, isCompleted: true },
      { userId: 'tester', startedAt: 1500, isTestData: true },
    ],
    demographicAnswers: [{ userId: 'visitor' }],
    questions: [
      {
        questionId: 'q1',
        questionText: 'First',
        ratings: [
          { userId: 'pilot', at: 510, isExplicit: true },
          { userId: 'rater', at: 1110, isExplicit: true },
          { userId: 'writer', at: 1210, isExplicit: false },
          { userId: 'tester', at: 1510, isExplicit: true },
        ],
        solutions: [
          { userId: 'pilot', at: 505 },
          { userId: 'writer', at: 1210 },
          { userId: 'maker', at: 1410 },
        ],
      },
    ],
    ...overrides,
  };
}

describe('computeParticipation', () => {
  it('splits everyone who entered into participated and not engaged', () => {
    const { stats } = computeParticipation(input());

    expect(stats).toMatchObject({
      totalEntered: 4,
      totalParticipated: 3,
      totalNotEngaged: 1,
      totalEvaluators: 2,
      totalSolutionAdders: 2,
      totalSolutions: 3,
      totalCompleted: 2,
      totalTest: 1,
    });
    expect(stats.questions).toEqual([{ questionId: 'q1', questionText: 'First', participants: 3 }]);
  });

  it('leaves the pilot out of every number once liveSince is set', () => {
    const { stats, enteredIds } = computeParticipation(
      input({ survey: { creatorId: 'maker', liveSince: LIVE } })
    );

    expect(enteredIds).toEqual(new Set(['rater', 'writer', 'visitor']));
    expect(stats).toMatchObject({
      totalEntered: 3,
      totalParticipated: 2,
      totalNotEngaged: 1,
      totalSolutions: 2,
      totalCompleted: 1,
    });
    expect(stats.questions[0].participants).toBe(2);
  });

  describe('personal details', () => {
    const page = (position: number) => ({
      demographicPageId: `page-${position}`,
      title: 'About you',
      position,
      required: true,
      customQuestionIds: [],
      includeInheritedQuestions: false,
      excludedInheritedQuestionIds: [],
    });
    const demographicAnswers = [
      { userId: 'pilot', at: 501 },
      { userId: 'rater', at: 1101 },
      { userId: 'rater', at: 1102 },
      { userId: 'visitor', at: 1301 },
      { userId: 'tester', at: 1501 },
    ];

    it('counts each counted person once, however many details they gave', () => {
      const { stats } = computeParticipation(
        input({
          survey: { creatorId: 'maker', liveSince: LIVE, demographicPages: [page(0)] },
          demographicAnswers,
        })
      );

      expect(stats.details).toEqual({ participants: 2, position: 0 });
    });

    it.each([
      [[-1, 2, 1], 1],
      [[-1], -1],
    ])('places pages at %j by the first one people meet', (positions, expected) => {
      const { stats } = computeParticipation(
        input({ survey: { creatorId: 'maker', demographicPages: positions.map(page) } })
      );

      expect(stats.details?.position).toBe(expected);
    });

    it('is missing when the survey has no details page', () => {
      expect(computeParticipation(input({ demographicAnswers })).stats.details).toBeUndefined();
    });
  });

  it('keeps out a pilot participant who came back later', () => {
    const { enteredIds } = computeParticipation({
      survey: { creatorId: 'maker', liveSince: LIVE },
      progress: [{ userId: 'returning', startedAt: 2000 }],
      demographicAnswers: [],
      questions: [
        {
          questionId: 'q1',
          questionText: 'First',
          ratings: [],
          solutions: [{ userId: 'returning', at: 500 }],
        },
      ],
    });

    expect(enteredIds.size).toBe(0);
  });

  it('counts someone who started exactly at the cutoff, not someone with no known time', () => {
    const { enteredIds } = computeParticipation({
      survey: { creatorId: 'maker', liveSince: LIVE },
      progress: [{ userId: 'first', startedAt: LIVE }],
      demographicAnswers: [{ userId: 'undated' }],
      questions: [],
    });

    expect(enteredIds).toEqual(new Set(['first']));
  });
});
