/**
 * What a person sees of the documents of one question: the question, the
 * documents they may open, and their own evaluations.
 */
import type { Firestore } from 'firebase-admin/firestore';
import {
  Collections,
  documentsLeft,
  evaluationType as EvaluationType,
  motherQuestionCase,
  rankDocuments,
  type Evaluation,
} from '@freedi/shared-types';
import { canAccessDocument, type ParticipantIdentity } from '@/lib/auth/requestIdentity';
import type { FamilyDocumentView, FamilyView } from '@/types/documentFamily';
import { denyResearchWrite } from './access';
import { plainText } from './emailContent';
import { readOfficialParagraphs, type DocumentFamily, type FamilyDocument } from './family';
import { hidesNames } from './names';

/** About two lines of a card. */
const EXCERPT_LENGTH = 220;

async function excerptOf(db: Firestore, documentId: string): Promise<string> {
  const paragraphs = await readOfficialParagraphs(db, documentId, 2);
  const text = paragraphs.map(({ statement }) => plainText(statement)).join(' ');

  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…` : text;
}

async function myEvaluationOf(db: Firestore, documentId: string, uid: string | undefined): Promise<number | null> {
  if (!uid) return null;
  const stored = (await db.collection(Collections.evaluations).doc(`${uid}--${documentId}`).get()).data() as
    | Evaluation
    | undefined;

  return typeof stored?.evaluation === 'number' ? stored.evaluation : null;
}

function numberAuthors(documents: FamilyDocument[]): Map<string, number> {
  const numbers = new Map<string, number>();
  for (const { creatorId } of [...documents].sort((a, b) => a.createdAt - b.createdAt)) {
    if (!numbers.has(creatorId)) numbers.set(creatorId, numbers.size + 1);
  }

  return numbers;
}

/** Thumbs where the question asks for like or dislike; five faces for anything else. */
export function scaleOf(family: DocumentFamily): FamilyView['scale'] {
  const type = family.question?.statementSettings?.evaluationType;

  return type === EvaluationType.likeDislike ? 'thumbs' : 'faces';
}

export async function describeFamily(
  db: Firestore,
  family: DocumentFamily,
  identity: ParticipantIdentity | null
): Promise<FamilyView> {
  const uid = identity?.verified && !identity.isAnonymous ? identity.uid : undefined;
  const opened = await Promise.all(
    family.documents.map(async (member) => ((await canAccessDocument(db, member.statementId, identity, member)) ? member : null))
  );
  const visible = opened.filter((member): member is FamilyDocument => member !== null);
  const authorNumbers = numberAuthors(family.documents);
  const isHidingNames = hidesNames(family.root);

  const documents: FamilyDocumentView[] = await Promise.all(
    rankDocuments(visible).map(async (member) => ({
      documentId: member.statementId,
      title: plainText(member.statement),
      excerpt: await excerptOf(db, member.statementId),
      createdAt: member.createdAt,
      isFirst: member.statementId === family.root.statementId,
      isDraft: member.researchIsDraft === true,
      isMine: uid !== undefined && member.creatorId === uid,
      authorName: isHidingNames ? null : (member.creator?.displayName ?? null),
      authorNumber: authorNumbers.get(member.creatorId) ?? 0,
      score: member.consensus ?? 0,
      evaluatorCount: member.evaluation?.numberOfEvaluators ?? 0,
      myEvaluation: await myEvaluationOf(db, member.statementId, uid),
    }))
  );

  return {
    questionId: family.question?.statementId ?? null,
    questionText: family.question ? plainText(family.question.statement) : null,
    questionState: motherQuestionCase(family.question, family.documents),
    firstDocumentId: family.root.statementId,
    firstTitle: plainText(family.root.statement),
    documents,
    left: uid ? documentsLeft(family.documents, uid) : 0,
    scale: scaleOf(family),
    mayWrite: (await denyResearchWrite(db, family.root.statementId, identity)) === null,
  };
}
