/** Ask the AI for a draft and wait for it. Nothing it writes is kept. */
import { logError } from '@/lib/utils/errorHandling';

const POLL_MS = 1000;
const MAX_POLLS = 40;
const CONFLICT = 409;

export type DraftAnswer = { state: 'ready'; texts: string[] } | { state: 'failed' | 'limit' };

/** 'question': the question a whole document answers; its target is the document. */
export type DraftKind = 'join' | 'premises' | 'consequences' | 'question';

const FAILED: DraftAnswer = { state: 'failed' };

export async function askDraft(targetId: string, kind: DraftKind, answer?: string): Promise<DraftAnswer> {
  try {
    const asked = await fetch('/api/research/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ targetId, kind, answer }),
    });
    if (asked.status === CONFLICT) return { state: 'limit' };
    if (!asked.ok) return FAILED;
    const { requestId } = (await asked.json()) as { requestId: string };
    // The server reads a document, not a wording, only when told the kind
    const query = new URLSearchParams({ targetId, requestId, kind });

    for (let poll = 0; poll < MAX_POLLS; poll++) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      const response = await fetch(`/api/research/drafts?${query}`, { cache: 'no-store', credentials: 'include' });
      if (!response.ok) return FAILED;
      const { texts, hasFailed } = (await response.json()) as { texts: string[] | null; hasFailed: boolean };
      if (hasFailed) return FAILED;
      if (texts) return { state: 'ready', texts };
    }
  } catch (error) {
    logError(error, { operation: 'researchMode.askDraft', metadata: { kind } });
  }

  return FAILED;
}
