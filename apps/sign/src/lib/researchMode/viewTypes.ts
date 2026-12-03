/** What `GET /api/research/documents/[documentId]` answers. Safe in the browser. */
import type { ReplacementBlock, ResearchScore, ResearchValidity } from '@freedi/shared-types';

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

export interface ResearchDocumentView {
  documentId: string;
  writeBlock: WriteBlock;
  isAdmin: boolean;
  canPropose: boolean;
  /** Current wording first in each paragraph. */
  wordings: WordingView[];
  /** Texts that were current, newest first. */
  earlier: WordingView[];
  /** Only paragraphs the server has looked at. */
  replacements: ReplacementView[];
  /** How often the reader gets email about the document; null when not signed in. */
  following: 'instant' | 'daily' | 'none' | null;
  /** The reader's own id, to know their old comments. */
  myId: string | null;
}
