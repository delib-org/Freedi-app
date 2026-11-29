'use client';

import { ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslation } from '@freedi/shared-i18n/next';
import { useToast } from '@/components/shared/Toast';
import { UI } from '@/constants/common';
import type { PendingAnswer, PendingAnswerDraft, PendingAnswerResult } from '@/lib/pendingAnswers/types';
import AnswerNotices from './AnswerNotices';
import { resultMessage } from './answerMessages';
import { PendingAnswersContext, type PendingAnswersContextValue } from './pendingAnswersContext';
import { usePendingAnswersQueue, type PendingAnswersQueue } from './usePendingAnswersQueue';

/** Still on its way: closing the tab now would lose it (or save it unchosen). */
function isUnfinished(answer: PendingAnswer): boolean {
  return answer.status === 'checking' || answer.status === 'saving' || answer.status === 'needsChoice';
}

/** Warn before the tab closes while an answer is still on its way. */
function useLeaveWarning(isActive: boolean): void {
  useEffect(() => {
    if (!isActive) return;

    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Chrome shows its own wording, but only when returnValue is set
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);

    return () => window.removeEventListener('beforeunload', warn);
  }, [isActive]);
}

/**
 * A choice the participant did not make is saved as written — when they move
 * to another page (next question, /complete) and when the tab goes away.
 */
function useSaveIgnoredChoices(queue: PendingAnswersQueue, pathname: string): void {
  const { saveOpenChoicesAsWritten } = queue;
  const lastPathnameRef = useRef(pathname);

  useEffect(() => {
    if (lastPathnameRef.current === pathname) return;
    lastPathnameRef.current = pathname;
    saveOpenChoicesAsWritten();
  }, [pathname, saveOpenChoicesAsWritten]);

  useEffect(() => {
    const saveNow = () => saveOpenChoicesAsWritten({ unloading: true });
    window.addEventListener('pagehide', saveNow);

    return () => window.removeEventListener('pagehide', saveNow);
  }, [saveOpenChoicesAsWritten]);
}

/**
 * Holds the participant's pending answers for the whole session, above every
 * route, so their notices survive moving between questions and reaching
 * /complete. Mount inside ToastProvider and the translation provider.
 */
export function PendingAnswersProvider({ children }: { children: ReactNode }) {
  const translator = useTranslation();
  const { showToast } = useToast();
  const pathname = usePathname() ?? '';

  const announceAdded = (_answer: PendingAnswer, result: PendingAnswerResult) => {
    showToast({
      type: result.kind === 'addedSome' ? 'warning' : 'success',
      message: resultMessage(result, translator),
      duration: UI.PENDING_ANSWER_TOAST_MS,
    });
  };
  const queue = usePendingAnswersQueue({ onAdded: announceAdded, pathname });

  useLeaveWarning(queue.answers.some(isUnfinished));
  useSaveIgnoredChoices(queue, pathname);

  const { answers, submitAnswer: enqueueAnswer } = queue;
  const receivedMessage = translator.t('mc.pendingAnswer.received');
  const submitAnswer = useCallback(
    (draft: PendingAnswerDraft) => {
      enqueueAnswer(draft, pathname);
      showToast({ type: 'success', message: receivedMessage, duration: UI.PENDING_ANSWER_TOAST_MS });
    },
    [enqueueAnswer, pathname, receivedMessage, showToast],
  );

  const value = useMemo<PendingAnswersContextValue>(
    () => ({ answers, submitAnswer }),
    [answers, submitAnswer],
  );

  return (
    <PendingAnswersContext.Provider value={value}>
      {children}
      <AnswerNotices queue={queue} pathname={pathname} />
    </PendingAnswersContext.Provider>
  );
}
