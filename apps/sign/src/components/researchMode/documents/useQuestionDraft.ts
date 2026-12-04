'use client';

import { useEffect, useRef, useState } from 'react';
import { askDraft, type DraftAnswer } from '@/lib/researchMode/askDraft';

export type QuestionDraft = 'idle' | 'writing' | 'ready' | 'failed';

/**
 * Asks the AI once for the question all the documents answer.
 * `onText` gets its sentence, or '' with `hasFailed` when it did not help.
 */
export function useQuestionDraft(
  documentId: string,
  isNeeded: boolean,
  onText: (text: string, hasFailed: boolean) => void
): QuestionDraft {
  const [answer, setAnswer] = useState<DraftAnswer | null>(null);
  const askedRef = useRef<Promise<DraftAnswer> | null>(null);
  const onTextRef = useRef(onText);

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  useEffect(() => {
    if (!isNeeded) return;
    let isLive = true;
    askedRef.current ??= askDraft(documentId, 'question');
    void askedRef.current.then((got) => {
      if (!isLive) return;
      setAnswer(got);
      const text = got.state === 'ready' ? (got.texts[0]?.trim() ?? '') : '';
      onTextRef.current(text, text === '');
    });

    return () => {
      isLive = false;
    };
  }, [documentId, isNeeded]);

  if (!isNeeded) return 'idle';
  if (!answer) return 'writing';

  return answer.state === 'ready' && answer.texts[0]?.trim() ? 'ready' : 'failed';
}
