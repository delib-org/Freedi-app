'use client';

import { useCallback, useRef, useState } from 'react';
import {
  addAnswerAsNew,
  checkAnswer,
  keepAnswerAsOne,
  mergeAnswer,
  splitAnswer,
} from '@/lib/pendingAnswers/answerPipeline';
import type {
  AnswerOutcome,
  AnswerRequest,
  PendingAnswer,
  PendingAnswerDraft,
  PendingAnswerStatus,
} from '@/lib/pendingAnswers/types';
import { logError } from '@/lib/utils/errorHandling';
import type { SplitSuggestion } from '@/types/api';
import type { AnswerStep, PendingAnswersQueue, QueueOptions } from './pendingAnswersQueueTypes';

export type { PendingAnswersQueue } from './pendingAnswersQueueTypes';

const KEEPALIVE: RequestInit = { keepalive: true };

function toRequest(answer: PendingAnswer): AnswerRequest {
  return {
    questionId: answer.question.questionId,
    text: answer.text,
    author: answer.author,
    settings: answer.settings,
  };
}

/**
 * The pending answers of this browser tab and the one-at-a-time queue that
 * works through them. Order matters: the per-user answer limit is counted per
 * request, so two answers saved together would race it.
 */
export function usePendingAnswersQueue({ onAdded, pathname }: QueueOptions): PendingAnswersQueue {
  const [answers, setAnswers] = useState<PendingAnswer[]>([]);
  // Read by event handlers and queued jobs, which must not see a stale render
  const answersRef = useRef<PendingAnswer[]>([]);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const nextIdRef = useRef(0);
  const onAddedRef = useRef(onAdded);
  onAddedRef.current = onAdded;
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const editingIdRef = useRef<string | null>(null);
  /**
   * Answers waiting their turn to be added as written. A page that is
   * unloading sends these at once and takes them out, so the queue does not
   * send them a second time.
   */
  const queuedAddsRef = useRef<Set<string>>(new Set());

  const commit = useCallback((next: PendingAnswer[]) => {
    answersRef.current = next;
    setAnswers(next);
  }, []);

  const patch = useCallback(
    (id: string, changes: Partial<PendingAnswer>) => {
      commit(answersRef.current.map((answer) => (answer.id === id ? { ...answer, ...changes } : answer)));
    },
    [commit],
  );

  const remove = useCallback(
    (id: string) => commit(answersRef.current.filter((answer) => answer.id !== id)),
    [commit],
  );

  const isListed = useCallback(
    (id: string) => answersRef.current.some((answer) => answer.id === id),
    [],
  );

  /**
   * Run one step now and record where it left the answer. An answer that has
   * left the list meanwhile (replaced by its edit) is skipped, so it is not
   * saved next to the text that replaced it.
   */
  const runStep = useCallback(
    async (answer: PendingAnswer, step: AnswerStep): Promise<AnswerOutcome | null> => {
      if (!isListed(answer.id)) return null;

      try {
        return await step(answer, toRequest(answer));
      } catch (error) {
        // The pipeline never rejects; this only guards the queue against a bug in it
        logError(error, {
          operation: 'usePendingAnswersQueue.runStep',
          userId: answer.author.userId,
          questionId: answer.question.questionId,
        });

        return { status: 'notAdded', refusal: { reason: 'network' } };
      }
    },
    [isListed],
  );

  /** Queue the text as one new answer: no split, no merge, nothing asked. */
  const saveAsWritten = useCallback(
    (answer: PendingAnswer) => {
      patch(answer.id, { status: 'saving', refusal: undefined });
      queuedAddsRef.current.add(answer.id);
      queueRef.current = queueRef.current.then(async () => {
        // Already sent by an unloading page
        if (!queuedAddsRef.current.delete(answer.id)) return;
        const outcome = await runStep(answer, (_answer, request) => addAnswerAsNew(request));
        if (outcome) applyOutcomeRef.current(answer, outcome);
      });
    },
    [patch, runStep],
  );

  /** A choice can only be made on the page of its own question (or while its edit is open). */
  const canAskHere = useCallback(
    (answer: PendingAnswer) =>
      answer.pathname === pathnameRef.current || editingIdRef.current === answer.id,
    [],
  );

  const applyOutcome = useCallback(
    (answer: PendingAnswer, outcome: AnswerOutcome) => {
      if (outcome.status === 'added') {
        remove(answer.id);
        onAddedRef.current(answer, outcome.result);

        return;
      }
      if (outcome.status === 'notAdded') {
        patch(answer.id, { status: 'notAdded', refusal: outcome.refusal, choice: undefined });

        return;
      }
      // The participant already moved on: no later navigation is certain to
      // come (they may be on /complete), so nothing waits for a choice
      if (!canAskHere(answer)) {
        saveAsWritten(answer);

        return;
      }
      patch(answer.id, { status: 'needsChoice', choice: outcome.choice });
    },
    [canAskHere, patch, remove, saveAsWritten],
  );
  // saveAsWritten and applyOutcome call each other; the ref breaks the cycle
  const applyOutcomeRef = useRef(applyOutcome);
  applyOutcomeRef.current = applyOutcome;

  const runAndApply = useCallback(
    async (answer: PendingAnswer, step: AnswerStep) => {
      const outcome = await runStep(answer, step);
      if (outcome) applyOutcomeRef.current(answer, outcome);
    },
    [runStep],
  );

  /** Run `step` on the answer when its turn comes. */
  const enqueue = useCallback(
    (answer: PendingAnswer, step: AnswerStep) => {
      queueRef.current = queueRef.current.then(() => runAndApply(answer, step));
    },
    [runAndApply],
  );

  /** Move an answer on from `from`, then run `step` when its turn comes. */
  const advance = useCallback(
    (id: string, from: PendingAnswerStatus, to: 'checking' | 'saving', step: AnswerStep) => {
      const answer = answersRef.current.find((candidate) => candidate.id === id);
      // A second tap on the same choice finds the answer already moved on
      if (!answer || answer.status !== from) return;

      patch(id, { status: to, refusal: undefined });
      enqueue(answer, step);
    },
    [enqueue, patch],
  );

  const check: AnswerStep = useCallback(
    (answer, request) => checkAnswer(request, { onSaving: () => patch(answer.id, { status: 'saving' }) }),
    [patch],
  );

  const submitAnswer = useCallback(
    (draft: PendingAnswerDraft, pathname: string) => {
      const { replacesId, ...content } = draft;
      const replaced = answersRef.current.find((candidate) => candidate.id === replacesId);
      const answer: PendingAnswer = {
        ...content,
        id: `pending-answer-${nextIdRef.current++}`,
        // An edited answer still belongs to the page of the one it replaces
        pathname: replaced?.pathname ?? pathname,
        status: 'checking',
      };
      const kept = answersRef.current.filter((candidate) => candidate !== replaced);
      commit([...kept, answer]);
      enqueue(answer, check);
    },
    [check, commit, enqueue],
  );

  const splitChosen = useCallback(
    (id: string, pieces: SplitSuggestion[]) =>
      advance(id, 'needsChoice', 'saving', (answer, request) =>
        splitAnswer(request, pieces, answer.choice?.type === 'split' ? answer.choice.pieceTargets : {}),
      ),
    [advance],
  );

  const keepAsOneChosen = useCallback(
    (id: string) =>
      advance(id, 'needsChoice', 'saving', (answer, request) =>
        answer.choice?.type === 'split' ? keepAnswerAsOne(request, answer.choice) : addAnswerAsNew(request),
      ),
    [advance],
  );

  const mergeChosen = useCallback(
    (id: string, targetStatementId: string) =>
      advance(id, 'needsChoice', 'saving', (_answer, request) => mergeAnswer(request, targetStatementId)),
    [advance],
  );

  const addAsNewChosen = useCallback(
    (id: string) => {
      const answer = answersRef.current.find((candidate) => candidate.id === id);
      if (answer?.status === 'needsChoice') saveAsWritten(answer);
    },
    [saveAsWritten],
  );

  const retry = useCallback((id: string) => advance(id, 'notAdded', 'checking', check), [advance, check]);

  /** The page is going away: send now, with keepalive, everything that only needs adding. */
  const sendNowAsWritten = useCallback(() => {
    const queued = queuedAddsRef.current;
    const toSend = answersRef.current.filter(
      (answer) => answer.status === 'needsChoice' || queued.has(answer.id),
    );
    for (const answer of toSend) {
      queued.delete(answer.id);
      patch(answer.id, { status: 'saving' });
      void runAndApply(answer, (_answer, request) => addAnswerAsNew(request, KEEPALIVE));
    }
  }, [patch, runAndApply]);

  const saveOpenChoicesAsWritten = useCallback(
    (options?: { unloading: boolean }) => {
      if (options?.unloading) {
        sendNowAsWritten();

        return;
      }
      answersRef.current
        // The answer being edited is about to be replaced; saving it too would add both
        .filter((answer) => answer.status === 'needsChoice' && answer.id !== editingIdRef.current)
        .forEach(saveAsWritten);
    },
    [saveAsWritten, sendNowAsWritten],
  );

  const beginEdit = useCallback((id: string) => {
    editingIdRef.current = id;
  }, []);

  const endEdit = useCallback(() => {
    const edited = answersRef.current.find((answer) => answer.id === editingIdRef.current);
    editingIdRef.current = null;
    // Cancelled after the participant moved on: its choice can no longer be asked
    if (edited?.status === 'needsChoice' && !canAskHere(edited)) saveAsWritten(edited);
  }, [canAskHere, saveAsWritten]);

  return {
    answers,
    submitAnswer,
    splitChosen,
    keepAsOneChosen,
    mergeChosen,
    addAsNewChosen,
    retry,
    dismiss: remove,
    beginEdit,
    endEdit,
    saveOpenChoicesAsWritten,
  };
}
