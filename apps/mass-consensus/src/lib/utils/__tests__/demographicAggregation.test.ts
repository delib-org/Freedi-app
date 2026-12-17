import type { UserDemographicQuestion } from '@freedi/shared-types';
import { aggregateDemographicAnswers } from '../demographicAggregation';
import type { DemographicAnswerRecord } from '../demographicAggregation';

const RESIDENCY = {
  userQuestionId: 'res',
  question: 'Residency',
  type: 'checkbox',
  options: [{ option: 'Old village' }, { option: 'Expansion' }, { option: 'Member' }],
} as UserDemographicQuestion;

const AGE = { userQuestionId: 'age', question: 'Age', type: 'number' } as UserDemographicQuestion;

function ticked(userId: string, options: string[], extra: Partial<DemographicAnswerRecord> = {}) {
  return { userQuestionId: 'res', userId, answerOptions: options, ...extra } as DemographicAnswerRecord;
}

describe('aggregateDemographicAnswers', () => {
  it('counts people, and each option by the people who ticked it', () => {
    const [result] = aggregateDemographicAnswers(
      [RESIDENCY],
      [
        ticked('a', ['Old village']),
        ticked('b', ['Old village', 'Member']),
        ticked('c', ['Expansion']),
      ]
    );

    expect(result.totalResponses).toBe(3);
    expect(result.optionCounts).toEqual([
      { option: 'Old village', count: 2 },
      { option: 'Expansion', count: 1 },
      { option: 'Member', count: 1 },
    ]);
    expect(result.multiAnswerCount).toBe(1);
  });

  it('does not count people who left the question empty', () => {
    const [result] = aggregateDemographicAnswers(
      [RESIDENCY],
      [ticked('a', ['Expansion']), ticked('b', []), ticked('c', [], { answer: '  ' })]
    );

    expect(result.totalResponses).toBe(1);
    expect(result.multiAnswerCount).toBe(0);
  });

  it('counts a person once when a backfilled copy of the answer exists', () => {
    const [result] = aggregateDemographicAnswers(
      [RESIDENCY],
      [
        ticked('a', ['Member'], { backfilled: true }),
        ticked('a', ['Old village']),
        ticked('b', ['Expansion'], { backfilled: true }),
      ]
    );

    expect(result.totalResponses).toBe(2);
    expect(result.optionCounts?.find((o) => o.option === 'Old village')?.count).toBe(1);
    expect(result.optionCounts?.find((o) => o.option === 'Member')?.count).toBe(0);
    expect(result.optionCounts?.find((o) => o.option === 'Expansion')?.count).toBe(1);
  });

  it('counts an option ticked twice by the same person once', () => {
    const [result] = aggregateDemographicAnswers([RESIDENCY], [ticked('a', ['Member', 'Member'])]);

    expect(result.optionCounts?.find((o) => o.option === 'Member')?.count).toBe(1);
    expect(result.multiAnswerCount).toBe(0);
  });

  it('counts a single-choice text answer as its option', () => {
    const radio = { ...RESIDENCY, type: 'radio' } as UserDemographicQuestion;
    const [result] = aggregateDemographicAnswers(
      [radio],
      [{ userQuestionId: 'res', userId: 'a', answer: 'Expansion' } as DemographicAnswerRecord]
    );

    expect(result.optionCounts?.find((o) => o.option === 'Expansion')?.count).toBe(1);
    expect(result.multiAnswerCount).toBeUndefined();
  });

  it('counts only valid numbers for a number question', () => {
    const [result] = aggregateDemographicAnswers(
      [AGE],
      [
        { userQuestionId: 'age', userId: 'a', answer: '40' },
        { userQuestionId: 'age', userId: 'b', answer: 'forty' },
        { userQuestionId: 'age', userId: 'c', answer: '52' },
      ] as DemographicAnswerRecord[]
    );

    expect(result.totalResponses).toBe(2);
    expect(result.numericStats?.median).toBe(46);
  });
});
