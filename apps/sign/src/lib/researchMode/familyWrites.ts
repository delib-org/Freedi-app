/**
 * The changes a person makes to the documents of a question: suggest one,
 * publish or delete their draft, evaluate one.
 */
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { Collections, documentsLeft, motherQuestionCase, Statement } from '@freedi/shared-types';
import type { ParticipantIdentity } from '@/lib/auth/requestIdentity';
import { FACE_VALUES, THUMB_VALUES, type DocumentStart, type FamilyView } from '@/types/documentFamily';
import { Refusal, STATUS } from './access';
import {
  buildDraftDocument,
  copyParagraphs,
  DOCUMENT_LIMITS,
  documentRef,
  ensureMotherQuestion,
  publishedSettings,
  readFamily,
  readOfficialParagraphs,
  type DocumentFamily,
  type FamilyDocument,
} from './family';

/** Under Firestore's 500 writes per batch. */
const BATCH_SIZE = 400;

export const QUESTION_TAKEN = 'Someone has just worded the question';
export const AT_LIMIT = 'You have suggested the most documents for this question';
export const NO_PARAGRAPH = 'Add at least one paragraph first';

export function readTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.trim() : '';
  if (!title || title.length > DOCUMENT_LIMITS.TITLE) {
    throw new Refusal(STATUS.BAD_REQUEST, `A title has 1 to ${DOCUMENT_LIMITS.TITLE} characters`);
  }

  return title;
}

export function readStart(value: unknown): DocumentStart {
  if (value === 'copy' || value === 'empty') return value;
  throw new Refusal(STATUS.BAD_REQUEST, 'Choose copy or empty');
}

async function writeInBatches(db: Firestore, statements: Statement[]): Promise<void> {
  for (let start = 0; start < statements.length; start += BATCH_SIZE) {
    const batch = db.batch();
    for (const statement of statements.slice(start, start + BATCH_SIZE)) {
      batch.set(db.collection(Collections.statements).doc(statement.statementId), statement);
    }
    await batch.commit();
  }
}

export interface NewDocumentInput {
  title: string;
  start: DocumentStart;
  /** Only when the question still needs words. */
  question: unknown;
}

/**
 * A draft under the question all the documents answer, wording or making the
 * question first when it needs it. A copy takes the text of `source` only.
 */
export async function suggestDocument(
  db: Firestore,
  source: FamilyDocument,
  identity: ParticipantIdentity,
  input: NewDocumentInput
): Promise<string> {
  const draft = await db.runTransaction(async (transaction) => {
    const family = await readFamily(db, source.statementId, transaction);
    if (!family) throw new Refusal(STATUS.NOT_FOUND, 'Not found');
    if (documentsLeft(family.documents, identity.uid) === 0) throw new Refusal(STATUS.CONFLICT, AT_LIMIT);
    const isWording = input.question !== undefined && input.question !== null && input.question !== '';
    if (isWording && motherQuestionCase(family.question, family.documents) === 'ready') {
      throw new Refusal(STATUS.CONFLICT, QUESTION_TAKEN);
    }

    const question = ensureMotherQuestion(transaction, db, family, identity, input.question);
    const created = buildDraftDocument(question, family.root, identity, input.title);
    transaction.set(documentRef(db, created.statementId), created);

    return { created, root: family.root };
  });

  if (input.start === 'copy') {
    const paragraphs = await readOfficialParagraphs(db, source.statementId);
    await writeInBatches(db, copyParagraphs(paragraphs, draft.created, draft.root, identity));
  }

  return draft.created.statementId;
}

function ownDraft(family: DocumentFamily, documentId: string, identity: ParticipantIdentity): FamilyDocument {
  const member = family.documents.find(({ statementId }) => statementId === documentId);
  if (!member || member.researchIsDraft !== true || member.creatorId !== identity.uid) {
    throw new Refusal(STATUS.NOT_FOUND, 'Not found');
  }

  return member;
}

/** The draft opens to all who open the first document, in Research Mode from now on. */
export async function publishDraft(
  db: Firestore,
  family: DocumentFamily,
  documentId: string,
  identity: ParticipantIdentity
): Promise<FamilyDocument> {
  const member = ownDraft(family, documentId, identity);
  if ((await readOfficialParagraphs(db, documentId, 1)).length === 0) throw new Refusal(STATUS.BAD_REQUEST, NO_PARAGRAPH);

  const now = Date.now();
  await documentRef(db, documentId).update({
    researchIsDraft: FieldValue.delete(),
    hide: false,
    signSettings: publishedSettings(family.root),
    lastUpdate: now,
  });

  return { ...member, hide: false, researchIsDraft: undefined, lastUpdate: now };
}

/** Only a draft, only by its author: with its paragraphs. */
export async function deleteDraft(
  db: Firestore,
  family: DocumentFamily,
  documentId: string,
  identity: ParticipantIdentity
): Promise<void> {
  ownDraft(family, documentId, identity);
  const children = await db.collection(Collections.statements).where('parentId', '==', documentId).get();
  const refs = [...children.docs.map((doc) => doc.ref), documentRef(db, documentId)];
  for (let start = 0; start < refs.length; start += BATCH_SIZE) {
    const batch = db.batch();
    for (const ref of refs.slice(start, start + BATCH_SIZE)) batch.delete(ref);
    await batch.commit();
  }
}

export function readEvaluation(value: unknown, scale: FamilyView['scale']): number {
  const allowed: readonly number[] = scale === 'thumbs' ? THUMB_VALUES : FACE_VALUES;
  if (typeof value !== 'number' || !allowed.includes(value)) throw new Refusal(STATUS.BAD_REQUEST, 'Unknown evaluation');

  return value;
}

/**
 * An ordinary evaluation, as in every Freedi question: the standard functions
 * compute the document's score from it. Never of a draft, never of one's own.
 *
 * @param value - null removes it.
 */
export async function evaluateDocument(
  db: Firestore,
  member: FamilyDocument,
  identity: ParticipantIdentity,
  value: number | null
): Promise<void> {
  if (member.researchIsDraft === true) throw new Refusal(STATUS.NOT_FOUND, 'Not found');
  if (member.creatorId === identity.uid) throw new Refusal(STATUS.FORBIDDEN, 'Others evaluate your document');
  const evaluationId = `${identity.uid}--${member.statementId}`;
  const ref = db.collection(Collections.evaluations).doc(evaluationId);
  if (value === null) {
    await ref.delete();

    return;
  }
  await ref.set({
    evaluationId,
    parentId: member.parentId,
    statementId: member.statementId,
    evaluatorId: identity.uid,
    evaluator: { uid: identity.uid, displayName: '', email: '', photoURL: '', isAnonymous: false },
    evaluation: value,
    updatedAt: Date.now(),
  });
}
