import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSurveyById } from '@/lib/firebase/surveys';
import SurveyEditView from '@/components/admin/SurveyEditView';
import { parseSurveyEditTab } from '@/components/admin/surveyEditTabs';

interface PageProps {
  params: { id: string };
  searchParams?: { tab?: string | string[] };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const survey = await getSurveyById(params.id);

  return {
    title: survey ? `Edit: ${survey.title} | Freedi Admin` : 'Survey Not Found',
  };
}

/**
 * Survey edit page
 */
export default async function EditSurveyPage({ params, searchParams }: PageProps) {
  const survey = await getSurveyById(params.id);

  if (!survey) {
    notFound();
  }

  return (
    <div className="page">
      <SurveyEditView survey={survey} initialTab={parseSurveyEditTab(searchParams?.tab)} />
    </div>
  );
}

export const dynamic = 'force-dynamic';
