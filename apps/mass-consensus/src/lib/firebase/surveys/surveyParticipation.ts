import type { Survey } from '@/types/survey';
import { isCountedParticipant } from './surveyStats';

type CountingSurvey = Pick<Survey, 'creatorId' | 'liveSince'> &
  Partial<Pick<Survey, 'demographicPages'>>;

/** One thing a person did in the survey; `at` is missing on old records. */
export interface ParticipantTrace {
  userId?: string;
  at?: number;
}

export interface RatingTrace extends ParticipantTrace {
  /** False for the automatic +1 a person gets on their own answer */
  isExplicit: boolean;
}

export interface QuestionActivity {
  questionId: string;
  questionText: string;
  ratings: RatingTrace[];
  solutions: ParticipantTrace[];
}

export interface ProgressTrace {
  userId?: string;
  startedAt?: number;
  isCompleted?: boolean;
  isTestData?: boolean;
}

export interface ParticipationInput {
  survey: CountingSurvey;
  progress: ProgressTrace[];
  demographicAnswers: ParticipantTrace[];
  questions: QuestionActivity[];
}

export interface QuestionParticipation {
  questionId: string;
  questionText: string;
  /** People who rated or answered this question */
  participants: number;
}

/** The personal details stage of the survey */
export interface DetailsParticipation {
  /** People who filled in at least one personal detail */
  participants: number;
  /** Where the first details page sits: 0 = before the questions, n = after question n, -1 = after all */
  position: number;
}

/** Always true: totalEntered = totalParticipated + totalNotEngaged */
export interface ParticipationStats {
  totalEntered: number;
  totalParticipated: number;
  totalNotEngaged: number;
  totalEvaluators: number;
  totalSolutionAdders: number;
  totalSolutions: number;
  totalCompleted: number;
  /** People left out because they are flagged as test data */
  totalTest: number;
  questions: QuestionParticipation[];
  /** Missing when the survey has no details page */
  details?: DetailsParticipation;
}

export interface ParticipationResult {
  stats: ParticipationStats;
  /** The people behind `totalEntered` */
  enteredIds: Set<string>;
  evaluatorIds: Set<string>;
}

/** Earliest known moment of each person; undefined when no record has a time. */
function getFirstSeen(input: ParticipationInput): Map<string, number | undefined> {
  const firstSeen = new Map<string, number | undefined>();
  const see = (userId: string | undefined, at: number | undefined) => {
    if (!userId) return;
    const known = firstSeen.get(userId);
    const isEarlier = at !== undefined && (known === undefined || at < known);
    firstSeen.set(userId, isEarlier ? at : known);
  };

  input.progress.forEach((p) => see(p.userId, p.startedAt));
  input.demographicAnswers.forEach((a) => see(a.userId, a.at));
  for (const question of input.questions) {
    question.ratings.forEach((r) => see(r.userId, r.at));
    question.solutions.forEach((s) => see(s.userId, s.at));
  }

  return firstSeen;
}

/** Position of the details page people meet first; undefined when there is none. */
function getDetailsPosition({ demographicPages = [] }: CountingSurvey): number | undefined {
  const positions = demographicPages.map((page) => page.position);
  const beforeTheEnd = positions.filter((position) => position >= 0);

  return beforeTheEnd.length > 0 ? Math.min(...beforeTheEnd) : positions[0];
}

/**
 * Every participation number on the Results tab, from one set of people.
 * Left out: the creator, people flagged as test data, and - when the survey has
 * a `liveSince` - anyone first seen before it, or whose time is unknown.
 */
export function computeParticipation(input: ParticipationInput): ParticipationResult {
  const { survey, progress, questions } = input;
  const { liveSince } = survey;
  const isLive = (at: number | undefined) =>
    liveSince === undefined || (at !== undefined && at >= liveSince);

  const testIds = new Set(progress.filter((p) => p.isTestData === true).map((p) => p.userId));
  const enteredIds = new Set<string>();
  let totalTest = 0;
  getFirstSeen(input).forEach((at, userId) => {
    if (!isCountedParticipant(userId, survey) || !isLive(at)) return;
    if (testIds.has(userId)) totalTest++;
    else enteredIds.add(userId);
  });

  const countedIds = (traces: ParticipantTrace[]) =>
    traces.flatMap(({ userId }) => (userId && enteredIds.has(userId) ? [userId] : []));

  const evaluatorIds = new Set<string>();
  const solutionAdderIds = new Set<string>();
  const participantIds = new Set<string>();
  let totalSolutions = 0;

  const questionStats = questions.map(({ questionId, questionText, ratings, solutions }) => {
    const adders = countedIds(solutions);
    const questionIds = new Set([...countedIds(ratings), ...adders]);

    countedIds(ratings.filter((r) => r.isExplicit)).forEach((id) => evaluatorIds.add(id));
    adders.forEach((id) => solutionAdderIds.add(id));
    questionIds.forEach((id) => participantIds.add(id));
    // Solutions are counted as content: the creator's own ones are included
    totalSolutions += solutions.filter((s) => isLive(s.at)).length;

    return { questionId, questionText, participants: questionIds.size };
  });

  const detailsPosition = getDetailsPosition(survey);
  const detailsIds = new Set(countedIds(input.demographicAnswers));
  const completedIds = new Set(countedIds(progress.filter((p) => p.isCompleted === true)));

  return {
    stats: {
      totalEntered: enteredIds.size,
      totalParticipated: participantIds.size,
      totalNotEngaged: enteredIds.size - participantIds.size,
      totalEvaluators: evaluatorIds.size,
      totalSolutionAdders: solutionAdderIds.size,
      totalSolutions,
      totalCompleted: completedIds.size,
      totalTest,
      questions: questionStats,
      ...(detailsPosition !== undefined && {
        details: { participants: detailsIds.size, position: detailsPosition },
      }),
    },
    enteredIds,
    evaluatorIds,
  };
}
