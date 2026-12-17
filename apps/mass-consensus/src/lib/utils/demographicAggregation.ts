import type { UserDemographicQuestion } from '@freedi/shared-types';
import { computeNumericDistribution } from './numericDistribution';
import type { NumericDistribution } from './numericDistribution';

export interface DemographicOptionCount {
  option: string;
  /** People who picked this option. */
  count: number;
}

export interface DemographicQuestionResult {
  userQuestionId: string;
  question: string;
  type: string;
  /** People who gave an answer; empty answers are not counted. */
  totalResponses: number;
  optionCounts?: DemographicOptionCount[];
  /** On a several-answers question: people who ticked more than one option. */
  multiAnswerCount?: number;
  numericStats?: NumericDistribution;
}

/** A stored answer; the shared type leaves out who gave it. */
export type DemographicAnswerRecord = UserDemographicQuestion & {
  userId?: string;
  backfilled?: boolean;
};

const OPTION_TYPES = ['radio', 'checkbox', 'dropdown'];
const NUMERIC_TYPES = ['range', 'number'];

function selectedOptions(answer: DemographicAnswerRecord): string[] {
  if (answer.answerOptions && answer.answerOptions.length > 0) return answer.answerOptions;
  const text = answer.answer?.trim();

  return text ? [text] : [];
}

function hasAnswer(answer: DemographicAnswerRecord): boolean {
  return selectedOptions(answer).length > 0;
}

/**
 * One answer per person. A backfilled copy is used only when the person has no
 * original answer, so nobody is counted twice.
 */
function onePerPerson(answers: DemographicAnswerRecord[]): DemographicAnswerRecord[] {
  const byPerson = new Map<string, DemographicAnswerRecord>();
  const anonymous: DemographicAnswerRecord[] = [];
  for (const answer of answers) {
    if (!answer.userId) {
      anonymous.push(answer);
      continue;
    }
    const kept = byPerson.get(answer.userId);
    if (!kept || (kept.backfilled && !answer.backfilled)) byPerson.set(answer.userId, answer);
  }

  return [...byPerson.values(), ...anonymous];
}

function countOptions(
  question: UserDemographicQuestion,
  answers: DemographicAnswerRecord[]
): DemographicOptionCount[] {
  const counts = new Map<string, number>();
  for (const opt of question.options ?? []) counts.set(opt.option, 0);
  for (const answer of answers) {
    for (const option of new Set(selectedOptions(answer))) {
      counts.set(option, (counts.get(option) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries()).map(([option, count]) => ({ option, count }));
}

/**
 * Per question: how many people answered and, for option questions, how many
 * people picked each option. On a question where several answers could be
 * ticked, the option counts add up to more than the people who answered.
 */
export function aggregateDemographicAnswers(
  questions: UserDemographicQuestion[],
  answers: DemographicAnswerRecord[]
): DemographicQuestionResult[] {
  return questions.map((question) => {
    const answered = onePerPerson(
      answers.filter((a) => a.userQuestionId === question.userQuestionId)
    ).filter(hasAnswer);

    const result: DemographicQuestionResult = {
      userQuestionId: question.userQuestionId || '',
      question: question.question,
      type: question.type,
      totalResponses: answered.length,
    };

    if (OPTION_TYPES.includes(question.type)) {
      result.optionCounts = countOptions(question, answered);
      if (question.type === 'checkbox') {
        result.multiAnswerCount = answered.filter(
          (a) => new Set(selectedOptions(a)).size > 1
        ).length;
      }
    } else if (NUMERIC_TYPES.includes(question.type)) {
      const values = answered.map((a) => parseFloat(a.answer ?? '')).filter(Number.isFinite);
      result.totalResponses = values.length;
      result.numericStats = computeNumericDistribution(values);
    }

    return result;
  });
}
