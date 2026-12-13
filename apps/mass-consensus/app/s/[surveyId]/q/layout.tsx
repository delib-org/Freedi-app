import type { ReactNode } from 'react';
import SurveyEntryTracker from '@/components/survey/SurveyEntryTracker';

interface SurveyFlowLayoutProps {
  children: ReactNode;
  params: { surveyId: string };
}

/** Wraps every screen of the survey flow. */
export default function SurveyFlowLayout({ children, params }: SurveyFlowLayoutProps) {
  return (
    <>
      <SurveyEntryTracker surveyId={params.surveyId} />
      {children}
    </>
  );
}
