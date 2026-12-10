/** What `GET /api/research/documents/[documentId]` answers. Safe in the browser. */
import type { ReplacementBlock, ResearchLink, ResearchScore, ResearchValidity } from '@freedi/shared-types';

export type Polarity = 'strengthen' | 'critique';

/** Why the reader cannot write; null when they can. */
export type WriteBlock = 'signIn' | 'frozen' | 'readOnly' | null;

export interface AuthorView {
  isMine: boolean;
  /** null when the document hides names. */
  authorName: string | null;
  /** The same number for one person in the whole document. */
  authorNumber: number;
}

export interface ArgumentView extends AuthorView {
  argumentId: string;
  parentId: string;
  /** Empty when deleted. */
  text: string;
  sourceUrl: string | null;
  /** What the author chose. */
  chosen: Polarity;
  /** What the score counts; differs when the scorer corrected the author. */
  counted: Polarity;
  isScoring: boolean;
  /** Deleted, kept as a place for the live arguments below it. */
  isDeleted: boolean;
  validity: ResearchValidity | null;
  endorsements: number;
  rejections: number;
  /** 1, -1, 0 (cannot judge) or null (no answer). */
  myVote: number | null;
  createdAt: number;
  /** Came along from an earlier text, to be answered again. */
  isCarried: boolean;
  /** Its critic said that the new text answers it. */
  isAnswered: boolean;
  /** The critique it repeats stands on the earlier text. */
  stoodBefore: boolean;
  /** Its newer version, when its author answered a question by rewording it. */
  supersededBy: string | null;
  /** The question its new words answer. */
  answers: string | null;
}

export interface QuestionView extends AuthorView {
  questionId: string;
  /** The wording or argument it is about. */
  parentId: string;
  text: string;
  /** Wordings, or the new version of the argument. */
  answerIds: string[];
  createdAt: number;
}

/** A claim that must hold for a wording, or what would follow from it. */
export interface PartView extends AuthorView {
  partId: string;
  link: ResearchLink.premise | ResearchLink.consequence;
  text: string;
  wordingIds: string[];
  validity: ResearchValidity | null;
  endorsements: number;
  rejections: number;
  myVote: number | null;
  /** People who said that this wording does not need it. */
  notNeeded: number;
  isMyNotNeeded: boolean;
  isNeeded: boolean;
  isFromAnswer: boolean;
  /** The reader wrote a wording it is in: others judge it. */
  isInMyWording: boolean;
  /** How good it would be: -1 to 1; null when nobody said. */
  wanted: number | null;
  wantedCount: number;
  myWanted: number | null;
  arguments: ArgumentView[];
  createdAt: number;
}

export interface WordingView extends AuthorView {
  wordingId: string;
  paragraphId: string;
  isCurrent: boolean;
  text: string;
  improvesOn: string | null;
  score: ResearchScore | null;
  evaluators: number;
  myEvaluation: number | null;
  createdAt: number;
  arguments: ArgumentView[];
  /** On it and on its arguments. */
  questions: QuestionView[];
  parts: PartView[];
  /** The question its words answer. */
  answers: string | null;
  /** Set in the browser when `arguments` are those of one part of it. */
  inPart?: PartView;
  /** What its author wrote about it before the mode; not scored. */
  note: string | null;
  /** When another text took its place; null while it is in the running. */
  replacedAt: number | null;
}

/** How close a paragraph is to a new text. */
export interface ReplacementView {
  paragraphId: string;
  candidateId: string | null;
  blocks: ReplacementBlock[];
  /** 0..1, against the certainty the document asks for. */
  probability: number | null;
  certaintyNeeded: number;
  days: number;
  totalDays: number;
  isClose: boolean;
  isEligible: boolean;
}

/** About the whole document. A question's answers are the wordings with its id as `paragraphId`. */
export interface DocumentItemView extends AuthorView {
  itemId: string;
  text: string;
  createdAt: number;
}

export interface ResearchDocumentView {
  documentId: string;
  writeBlock: WriteBlock;
  isAdmin: boolean;
  canPropose: boolean;
  /** Current wording first in each paragraph. */
  wordings: WordingView[];
  /** Oldest first. */
  documentQuestions: DocumentItemView[];
  /** Remarks about the process, newest first. */
  processNotes: DocumentItemView[];
  /** Texts that were current, newest first. */
  earlier: WordingView[];
  /** Only paragraphs the server has looked at. */
  replacements: ReplacementView[];
  /** How often the reader gets email about the document; null when not signed in. */
  following: 'instant' | 'daily' | 'none' | null;
  /** The reader's own id, to know their old comments. */
  myId: string | null;
}
