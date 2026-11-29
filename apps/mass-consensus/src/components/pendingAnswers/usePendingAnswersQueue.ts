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
  PendingAnswerResult,
  PendingAnswerStatus,
} from '@/lib/pendingAnswers/types';
import { logError } from '@/lib/utils/errorHandling';
import type { SplitSuggestion } from '@/types/api';

type AnswerStep = (answer: PendingAnswer, request: AnswerRequest) => Promise<AnswerOutcome>;

interface QueueOptions {
  /** Called when an answer is saved; it has already left the list. */
  onAdded: (answer: PendingAnswer, result: PendingAnswerResult) => void;
}

export interface PendingAnswersQueue {
  answers: PendingAnswer[];
  submitAnswer: (draft: PendingAnswerDraft, pathname: string) => void;
  splitChosen: (id: string, pieces: SplitSuggestion[]) => void;
  keepAsOneChosen: (id: string) => void;
  mergeChosen: (id: string, targetStatementId: string) => void;
  addAsNewChosen: (id: string) => void;
  retry: (id: string) => void;
  dismiss: (id: string) => void;
  /**
   * Decision 2 of the spec: a choice the participant did not make is saved as
   * written. `unloading` sends it at once with `keepalive`, because a page
   * that is going away cannot wait its turn in the queue.
   */
  saveOpenChoicesAsWritten: (options?: { unloading: boolean }) => void;
}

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
export function usePendingAnswersQueue({ onAdded }: QueueOptions): PendingAnswersQueue {
  const [answers, setAnswers] = useState<PendingAnswer[]>([]);
  // Read by event handlers and queued jobs, which must not see a stale render
  const answersRef = useRef<PendingAnswer[]>([]);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const nextIdRef = useRef(0);
  const onAddedRef = useRef(onAdded);
  onAddedRef.current = onAdded;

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

  const applyOutcome = useCallback(
    (answer: PendingAnswer, outcome: AnswerOutcome) => {
      if (outcome.status === 'added') {
        remove(answer.id);
        onAddedRef.current(answer, outcome.result);

        return;
      }
      if (outcome.status === 'needsChoice') {
        patch(answer.id, { status: 'needsChoice', choice: outcome.choice });

        return;
      }
      patch(answer.id, { status: 'notAdded', refusal: outcome.refusal, choice: undefined });
    },
    [patch, remove],
  );

  const runStep = useCallback(
    async (answer: PendingAnswer, step: AnswerStep) => {
      try {
        applyOutcome(answer, await step(answer, toRequest(answer)));
      } catch (error) {
        // The pipeline never rejects; this only guards the queue against a bug in it
        logError(error, {
          operation: 'usePendingAnswersQueue.runStep',
          userId: answer.author.userId,
          questionId: answer.question.questionId,
        });
        applyOutcome(answer, { status: 'notAdded', refusal: { reason: 'network' } });
      }
    },
    [applyOutcome],
  );

  /** Run `step` on the answer when its turn comes. */
  const enqueue = useCallback(
    (answer: PendingAnswer, step: AnswerStep) => {
      queueRef.current = queueRef.current.then(() => runStep(answer, step));
    },
    [runStep],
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
    (id: string) => advance(id, 'needsChoice', 'saving', (_answer, request) => addAnswerAsNew(request)),
    [advance],
  );

  const retry = useCallback((id: string) => advance(id, 'notAdded', 'checking', check), [advance, check]);

  const saveOpenChoicesAsWritten = useCallback(
    (options?: { unloading: boolean }) => {
      const open = answersRef.current.filter((answer) => answer.status === 'needsChoice');
      for (const answer of open) {
        if (!options?.unloading) {
          addAsNewChosen(answer.id);
          continue;
        }
        patch(answer.id, { status: 'saving' });
        void runStep(answer, (_answer, request) => addAnswerAsNew(request, KEEPALIVE));
      }
    },
    [addAsNewChosen, patch, runStep],
  );

  return {
    answers,
    submitAnswer,
    splitChosen,
    keepAsOneChosen,
    mergeChosen,
    addAsNewChosen,
    retry,
    dismiss: remove,
    saveOpenChoicesAsWritten,
  };
}
