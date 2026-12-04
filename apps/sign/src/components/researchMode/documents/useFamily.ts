'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { HTTP, readFamily } from '@/lib/researchMode/documentsClient';
import type { FamilyView } from '@/types/documentFamily';

/** missing: not in Research Mode, or no such question; signIn / denied: a private document. */
export type FamilyStatus = 'loading' | 'ready' | 'failed' | 'missing' | 'signIn' | 'denied';

function statusOf(httpStatus: number): FamilyStatus {
  if (httpStatus === HTTP.NOT_FOUND) return 'missing';
  if (httpStatus === HTTP.UNAUTHORIZED) return 'signIn';

  return httpStatus === HTTP.FORBIDDEN ? 'denied' : 'failed';
}

export interface FamilyState {
  family: FamilyView | null;
  status: FamilyStatus;
  reload: () => Promise<void>;
}

/** The question and its documents, as the reader may see them. */
export function useFamily(path: string): FamilyState {
  const [family, setFamily] = useState<FamilyView | null>(null);
  const [status, setStatus] = useState<FamilyStatus>('loading');
  const requestRef = useRef(0);

  const reload = useCallback(async () => {
    // Answers may arrive out of order: only the newest counts
    const request = ++requestRef.current;
    const answer = await readFamily(path);
    if (request !== requestRef.current) return;
    if (answer.ok) {
      setFamily(answer.value);
      setStatus('ready');

      return;
    }
    setStatus(statusOf(answer.status));
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { family, status, reload };
}
