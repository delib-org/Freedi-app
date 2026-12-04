import type { ResearchHeatData } from '@/types/heatMap';
import { wordStateOf } from './view';
import type { ResearchDocumentView } from './viewTypes';

/** The scores of each paragraph's current text, for the Research Mode heat maps. */
export function researchHeatData({ wordings }: Pick<ResearchDocumentView, 'wordings'>): ResearchHeatData {
  const data: ResearchHeatData = { corroboration: {}, evaluation: {}, evaluationCount: {}, combined: {} };
  for (const wording of wordings) {
    const { paragraphId, score, evaluators } = wording;
    if (!wording.isCurrent || !score) continue;
    // Untested, its 50% says nothing
    if (wordStateOf(wording) !== 'untested') data.corroboration[paragraphId] = score.mean;
    if (evaluators > 0) {
      data.evaluation[paragraphId] = score.evaluation;
      data.evaluationCount[paragraphId] = evaluators;
    }
    data.combined[paragraphId] = score.combined;
  }

  return data;
}
