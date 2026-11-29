import type {
  AnswerOutcome,
  AnswerRequest,
  PendingAnswer,
  PendingAnswerDraft,
  PendingAnswerResult,
} from '@/lib/pendingAnswers/types';
import type { SplitSuggestion } from '@/types/api';

/** One piece of pipeline work on an answer; resolves to where it left the answer. */
export type AnswerStep = (answer: PendingAnswer, request: AnswerRequest) => Promise<AnswerOutcome>;

export interface QueueOptions {
  /** The page on screen: a choice that turns up for another page is saved as written. */
  pathname: string;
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
  /** "Edit" opened for this answer: it is left alone until the edit ends. */
  beginEdit: (id: string) => void;
  /** The edit modal closed, with or without a new submission. */
  endEdit: () => void;
  /**
   * Decision 2 of the spec: a choice the participant did not make is saved as
   * written. `unloading` sends it at once with `keepalive`, because a page
   * that is going away cannot wait its turn in the queue.
   */
  saveOpenChoicesAsWritten: (options?: { unloading: boolean }) => void;
}
