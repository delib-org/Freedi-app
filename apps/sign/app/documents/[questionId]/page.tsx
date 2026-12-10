import { Metadata } from 'next';
import { DEFAULT_BRAND_NAME } from '@/types';
import DocumentsPage from '@/components/researchMode/documents/DocumentsPage';

interface PageProps {
  params: Promise<{ questionId: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}

// The list may be private: no text of it in what is served to anyone
export const metadata: Metadata = { title: DEFAULT_BRAND_NAME };

export default async function QuestionDocumentsPage({ params, searchParams }: PageProps) {
  const { questionId } = await params;
  const { from } = await searchParams;

  return <DocumentsPage questionId={questionId} fromId={typeof from === 'string' ? from : undefined} />;
}
