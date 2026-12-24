'use client';

import { useEffect } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { pingSurveyEntry } from '@/lib/utils/surveyEntryPing';

interface SurveyEntryTrackerProps {
  surveyId: string;
}

/**
 * Records that the participant entered the survey. Rendered by the layout of
 * all survey screens, so it works whichever screen comes first (explanation,
 * demographics or a question) and survives moving between them while the
 * sign-in is still loading.
 */
export default function SurveyEntryTracker({ surveyId }: SurveyEntryTrackerProps) {
  const { isLoading } = useAuth();

  useEffect(() => {
    if (isLoading) return;
    pingSurveyEntry(surveyId);
  }, [isLoading, surveyId]);

  return null;
}
