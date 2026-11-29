'use client';

import { createContext, useContext } from 'react';
import type { PendingAnswer, PendingAnswerDraft } from '@/lib/pendingAnswers/types';

export interface PendingAnswersContextValue {
  /** Oldest first: the order they were submitted. */
  answers: PendingAnswer[];
  /** Take the participant's text and return at once; checking and saving happen in the background. */
  submitAnswer: (draft: PendingAnswerDraft) => void;
}

export const PendingAnswersContext = createContext<PendingAnswersContextValue | undefined>(undefined);

export function usePendingAnswers(): PendingAnswersContextValue {
  const context = useContext(PendingAnswersContext);
  if (!context) {
    throw new Error('usePendingAnswers must be used within PendingAnswersProvider');
  }

  return context;
}
