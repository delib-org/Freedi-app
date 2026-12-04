import type { MotherQuestionCase } from '@freedi/shared-types';

/** One document of a question, as its card shows it. */
export interface FamilyDocumentView {
  documentId: string;
  title: string;
  /** The first lines of its text. */
  excerpt: string;
  createdAt: number;
  isFirst: boolean;
  isDraft: boolean;
  isMine: boolean;
  /** null when the documents hide names. */
  authorName: string | null;
  authorNumber: number;
  /** -1..1, shown only on request. */
  score: number;
  evaluatorCount: number;
  myEvaluation: number | null;
}

/** The question all the documents answer, and the documents the reader may open. */
export interface FamilyView {
  questionId: string | null;
  questionText: string | null;
  questionState: MotherQuestionCase;
  firstDocumentId: string;
  firstTitle: string;
  /** Most wanted first; my drafts among them, marked. */
  documents: FamilyDocumentView[];
  /** How many more the reader may suggest. */
  left: number;
  scale: 'thumbs' | 'faces';
  /** False for guests, readers, blocked people and a frozen first document: no keys to suggest or evaluate. */
  mayWrite: boolean;
}

export type DocumentStart = 'copy' | 'empty';

/** The steps of a five-face evaluation, bad to good. */
export const FACE_VALUES = [-1, -0.5, 0, 0.5, 1] as const;
export const THUMB_VALUES = [-1, 1] as const;
