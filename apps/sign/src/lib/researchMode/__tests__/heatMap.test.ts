import { UNTESTED_RESEARCH_SCORE } from '@freedi/shared-types';
import { getResearchHeatValue } from '@/types/heatMap';
import { researchHeatData } from '../heatMap';
import type { ArgumentView, WordingView } from '../viewTypes';

const examined: ArgumentView = {
  argumentId: 'k', parentId: 'p', text: 'k', sourceUrl: null, chosen: 'critique', counted: 'critique', isScoring: true,
  isDeleted: false, validity: { alpha: 2, beta: 5, stands: 0.1, modelVersion: 'x' }, endorsements: 0, rejections: 3,
  myVote: null, createdAt: 1, isMine: false, authorName: 'A', authorNumber: 1, isCarried: false, isAnswered: false,
  stoodBefore: false, supersededBy: null, answers: null,
};
const wording = (change: Partial<WordingView>): WordingView => ({
  wordingId: 'w', paragraphId: 'p', isCurrent: true, text: 'Text', improvesOn: null, evaluators: 0, myEvaluation: null,
  score: UNTESTED_RESEARCH_SCORE, createdAt: 1, isMine: false, authorName: null, authorNumber: 0, note: null,
  replacedAt: null, arguments: [], questions: [], parts: [], answers: null, ...change,
});

describe('Research Mode heat maps', () => {
  const tested = wording({
    arguments: [examined], evaluators: 3,
    score: { ...UNTESTED_RESEARCH_SCORE, mean: 0.8, evaluation: 0.6, combined: 0.48 },
  });

  it('read the current text of each paragraph only', () => {
    const proposal = wording({ wordingId: 'o', isCurrent: false, score: { ...UNTESTED_RESEARCH_SCORE, mean: 0.1 } });
    const data = researchHeatData({ wordings: [tested, proposal] });
    expect(data).toEqual({ corroboration: { p: 0.8 }, evaluation: { p: 0.6 }, evaluationCount: { p: 3 }, combined: { p: 0.48 } });
  });

  it('leave out what was never tested or evaluated', () => {
    const data = researchHeatData({ wordings: [wording({}), wording({ paragraphId: 'q', score: null })] });
    expect(data.corroboration).toEqual({});
    expect(data.evaluation).toEqual({});
    expect(data.combined).toEqual({ p: 0 });
  });

  it('show each value in its own words and level', () => {
    const data = researchHeatData({ wordings: [tested] });
    expect(getResearchHeatValue('p', 'corroboration', data)).toMatchObject({ level: 5, displayValue: '80%' });
    expect(getResearchHeatValue('p', 'evaluation', data)).toMatchObject({ level: 5, displayValue: '+0.60 (3)' });
    expect(getResearchHeatValue('p', 'combined', data)).toMatchObject({ level: 4, displayValue: '+0.48' });
    expect(getResearchHeatValue('x', 'combined', data)).toBeNull();
  });
});
