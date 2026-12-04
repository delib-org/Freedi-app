/** The browser's side of the documents of one question: read, suggest, publish, evaluate. */
import { logError } from '@/lib/utils/errorHandling';
import type { DocumentStart, FamilyView } from '@/types/documentFamily';

/** The server's words for the refusals the screens explain (lib/researchMode/familyWrites.ts). */
export const QUESTION_TAKEN = 'Someone has just worded the question';
export const AT_LIMIT = 'You have suggested the most documents for this question';
export const NO_PARAGRAPH = 'Add at least one paragraph first';

export const HTTP = { UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409 } as const;
/** No answer from the server at all. */
const UNREACHED = 0;

export type Answer<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

export interface SuggestBody {
  title: string;
  start: DocumentStart;
  question?: string;
}

async function call<T>(path: string, operation: string, method?: 'POST' | 'DELETE', body?: object): Promise<Answer<T>> {
  try {
    const response = await fetch(path, {
      method,
      cache: 'no-store',
      credentials: 'include',
      ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const read = (await response.json().catch(() => ({}))) as T & { error?: unknown };
    if (!response.ok) {
      return { ok: false, status: response.status, error: typeof read.error === 'string' ? read.error : '' };
    }

    return { ok: true, value: read };
  } catch (error) {
    logError(error, { operation, metadata: { path, method } });

    return { ok: false, status: UNREACHED, error: '' };
  }
}

const documentPath = (documentId: string): string => `/api/research/documents/${encodeURIComponent(documentId)}`;

export const familyOfDocumentPath = (documentId: string): string => `${documentPath(documentId)}/family`;

export const familyOfQuestionPath = (questionId: string): string =>
  `/api/research/questions/${encodeURIComponent(questionId)}/documents`;

export function readFamily(path: string): Promise<Answer<FamilyView>> {
  return call<FamilyView>(path, 'researchDocuments.readFamily');
}

/** A new draft, from the document the reader stands on. */
export function suggestDocument(documentId: string, body: SuggestBody): Promise<Answer<{ documentId: string }>> {
  return call(familyOfDocumentPath(documentId), 'researchDocuments.suggestDocument', 'POST', body);
}

export function publishDraft(draftId: string): Promise<Answer<{ documentId: string }>> {
  return call(`${documentPath(draftId)}/draft`, 'researchDocuments.publishDraft', 'POST');
}

export function deleteDraft(draftId: string): Promise<Answer<object>> {
  return call(`${documentPath(draftId)}/draft`, 'researchDocuments.deleteDraft', 'DELETE');
}

/** null takes my evaluation away. */
export function evaluateDocument(documentId: string, evaluation: number | null): Promise<Answer<object>> {
  return call(`${documentPath(documentId)}/evaluation`, 'researchDocuments.evaluateDocument', 'POST', { evaluation });
}
