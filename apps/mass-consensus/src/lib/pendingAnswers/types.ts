/**
 * The pending answer: a participant's text from the moment they press submit
 * until it is added or refused. Browser memory only — never stored, gone on
 * reload — which is why these types live in the MC app and not in
 * shared-types. Spec: docs/ia/mc-background-idea-submit.md
 */

import type { Statement, SuggestionMode } from '@freedi/shared-types';
import type { SplitSuggestion } from '@/types/api';

export type PendingAnswerStatus = 'checking' | 'needsChoice' | 'saving' | 'added' | 'notAdded';

export type PendingAnswerChoice = 'split' | 'similar';

/** What the server found for one split piece, so auto-merge needs no second lookup. */
export interface PieceTarget {
  /** The piece text the server saw; an edited piece no longer matches and is looked up again. */
  text: string;
  /** Closest existing answer, null when nothing is similar, undefined when not looked up yet. */
  target?: string | null;
}

export interface SplitChoice {
  type: 'split';
  pieces: SplitSuggestion[];
  /** Keyed by SplitSuggestion id. */
  pieceTargets: Record<string, PieceTarget>;
  /** Answers similar to the whole text, asked about when the participant keeps it as one. */
  similarStatements: Statement[];
}

export interface SimilarChoice {
  type: 'similar';
  similarStatements: Statement[];
}

export type PendingAnswerChoiceData = SplitChoice | SimilarChoice;

export type PendingAnswerResult =
  | { kind: 'added' }
  | { kind: 'merged' }
  | { kind: 'addedMany'; count: number }
  | { kind: 'addedSome'; added: number; total: number };

export type PendingAnswerRefusal =
  /** `messageKey` is an i18n key from `moderationMessageKey()`. */
  | { reason: 'moderation'; messageKey: string }
  | { reason: 'minWords'; count: number }
  | { reason: 'limit' }
  | { reason: 'addDisabled' }
  | { reason: 'network' };

export type PendingAnswerRefusalReason = PendingAnswerRefusal['reason'];

/** Admin settings that steer the pipeline; they keep today's meaning. */
export interface PendingAnswerSettings {
  autoSplitMultiSuggestions: boolean;
  autoMergeSimilar: boolean;
  /** Per-question minimum word count; undefined or <= 0 means no minimum. */
  minWords?: number;
  suggestionMode?: SuggestionMode;
  /** False only when the host turned AI wording help off on the question; undefined means on. */
  phrasingHelp?: boolean;
}

/** The question an answer belongs to, kept so "Edit" can reopen its modal from any screen. */
export interface PendingAnswerQuestion {
  questionId: string;
  /** Position in a multi-question survey; undefined = no number. */
  questionNumber?: number;
  questionText?: string;
  questionDescription?: string;
}

export interface PendingAnswerAuthor {
  userId: string;
  userName?: string;
  /** Survey session id, so the author's +1 after an automatic merge carries its demographic anchor. */
  surveyId?: string;
}

/** What the pipeline needs to check and save one answer. */
export interface AnswerRequest {
  questionId: string;
  text: string;
  author: PendingAnswerAuthor;
  settings: PendingAnswerSettings;
}

/** What the participant hands over when pressing submit. */
export interface PendingAnswerDraft {
  text: string;
  question: PendingAnswerQuestion;
  author: PendingAnswerAuthor;
  settings: PendingAnswerSettings;
  /** Set by "Edit": the pending answer this one replaces. */
  replacesId?: string;
}

export interface PendingAnswer {
  id: string;
  text: string;
  question: PendingAnswerQuestion;
  author: PendingAnswerAuthor;
  settings: PendingAnswerSettings;
  /** Page the answer was submitted from; a notice shown elsewhere carries the question tag. */
  pathname: string;
  status: PendingAnswerStatus;
  choice?: PendingAnswerChoiceData;
  result?: PendingAnswerResult;
  refusal?: PendingAnswerRefusal;
}

/** Where the pipeline left an answer. */
export type AnswerOutcome =
  | { status: 'needsChoice'; choice: PendingAnswerChoiceData }
  | { status: 'added'; result: PendingAnswerResult }
  | { status: 'notAdded'; refusal: PendingAnswerRefusal };
