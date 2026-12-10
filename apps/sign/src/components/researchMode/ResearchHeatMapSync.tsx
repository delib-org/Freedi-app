'use client';

import { useEffect } from 'react';
import { researchHeatData } from '@/lib/researchMode/heatMap';
import { useHeatMapStore } from '@/store/heatMapStore';
import { useResearchMode } from './ResearchModeProvider';

/** Gives the heat maps the scores of the Research Mode view. Renders nothing. */
export default function ResearchHeatMapSync() {
  const { view } = useResearchMode();
  const setResearchData = useHeatMapStore((state) => state.setResearchData);

  useEffect(() => {
    if (view) setResearchData(researchHeatData(view));
  }, [view, setResearchData]);

  useEffect(() => () => setResearchData(null), [setResearchData]);

  return null;
}
