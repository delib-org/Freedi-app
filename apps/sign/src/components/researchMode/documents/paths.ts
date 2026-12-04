import type { FamilyView } from '@/types/documentFamily';

/** The list of a question's documents, remembering the document the reader came from. */
export function listPath(questionId: string, fromId?: string): string {
  const query = fromId ? `?from=${encodeURIComponent(fromId)}` : '';

  return `/documents/${encodeURIComponent(questionId)}${query}`;
}

/** The published documents the reader may open; drafts are not counted. */
export function publishedCount(family: FamilyView): number {
  return family.documents.filter(({ isDraft }) => !isDraft).length;
}
