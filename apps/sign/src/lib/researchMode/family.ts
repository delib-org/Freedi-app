/**
 * Other documents for the same question: a person who thinks a whole document
 * is wrong writes another one. Each is an ordinary option under one question,
 * rated like any option. Access and settings come from the first document.
 */
import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';
import {
  childTopParentId,
  Collections,
  createParagraphChildStatement,
  createStatementObject,
  isDocumentVisibleTo,
  isResearchModeOn,
  motherQuestionCase,
  firstDocumentOf,
  ParagraphType,
  SourceApp,
  Statement,
  StatementType,
} from '@freedi/shared-types';
import { NextRequest, NextResponse } from 'next/server';
import { denyWithoutDocumentAccess, getParticipantIdentity, type ParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { denyResearchWrite, Refusal, refuse, STATUS } from './access';
import { getAnonymousDisplayName } from '@/lib/utils/user';
import { plainText } from './emailContent';
import { hidesNames } from './names';

/** A Sign document as stored: Sign's settings are not in the shared schema. */
export type FamilyDocument = Statement & { signSettings?: Record<string, unknown>; isDocument?: boolean };

export interface DocumentFamily {
  root: FamilyDocument;
  question: Statement | undefined;
  /** The first document and every sister, drafts included. */
  documents: FamilyDocument[];
}

export const DOCUMENT_LIMITS = { TITLE: 200, QUESTION: 500 } as const;

/** The most paragraphs a copy takes: as many as Sign shows. */
const MAX_COPIED_PARAGRAPHS = 500;

/** Enough of a document for the AI to see what it is about. */
const EXCERPT_LENGTH = 6000;

function statementsOf(db: Firestore) {
  return db.collection(Collections.statements);
}

async function read(db: Firestore, id: string, transaction?: Transaction): Promise<FamilyDocument | undefined> {
  const ref = statementsOf(db).doc(id);
  const snapshot = transaction ? await transaction.get(ref) : await ref.get();

  return snapshot.data() as FamilyDocument | undefined;
}

/** The family of any of its documents; undefined unless the first one is in Research Mode. */
export async function readFamily(db: Firestore, documentId: string, transaction?: Transaction): Promise<DocumentFamily | undefined> {
  const member = await read(db, documentId, transaction);
  if (!member) return undefined;
  const rootId = firstDocumentOf(member);
  const root = rootId === documentId ? member : await read(db, rootId, transaction);
  if (!root || !isResearchModeOn(root.signSettings)) return undefined;

  const sistersQuery = statementsOf(db).where('researchFirstDocumentId', '==', rootId);
  const sisters = transaction ? await transaction.get(sistersQuery) : await sistersQuery.get();
  const question = root.parentId && root.parentId !== 'top' ? await read(db, root.parentId, transaction) : undefined;

  return {
    root,
    question: question?.statementType === StatementType.question ? question : undefined,
    documents: [root, ...sisters.docs.map((doc) => doc.data() as FamilyDocument)],
  };
}

/** What the caller may see of a family: drafts only their own. */
export function visibleDocuments(family: DocumentFamily, viewerId: string | undefined): FamilyDocument[] {
  return family.documents.filter((member) => member.statementId === family.root.statementId || isDocumentVisibleTo(member, viewerId));
}

function readQuestionText(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new Refusal(STATUS.BAD_REQUEST, 'Write the question');
  if (text.length > DOCUMENT_LIMITS.QUESTION) throw new Refusal(STATUS.BAD_REQUEST, 'The question is too long');

  return text;
}

/** As on every Research Mode statement: no email, and no name where names are hidden. */
function authorOf(identity: ParticipantIdentity, root: FamilyDocument) {
  return {
    uid: identity.uid,
    displayName: hidesNames(root) ? getAnonymousDisplayName(identity.uid) : (identity.displayName ?? getAnonymousDisplayName(identity.uid)),
    email: '',
    photoURL: '',
    isAnonymous: false,
  };
}

/**
 * The question all documents of the family answer. Worded by the first person
 * who suggests another document when it is missing or only repeats the title;
 * left alone once it is a real question.
 *
 * @returns The question the new document goes under.
 */
export function ensureMotherQuestion(
  transaction: Transaction,
  db: Firestore,
  family: DocumentFamily,
  identity: ParticipantIdentity,
  questionText: unknown,
): Statement {
  const { root, question } = family;
  const state = motherQuestionCase(question, family.documents);
  if (state === 'ready' && question) return question;

  const text = readQuestionText(questionText);
  if (state === 'needs-wording' && question) {
    const now = Date.now();
    transaction.update(statementsOf(db).doc(question.statementId), { statement: text, lastUpdate: now });

    return { ...question, statement: text, lastUpdate: now };
  }

  // No question above it: one is made in its place, and the document goes under it.
  const isTop = !root.parentId || root.parentId === 'top';
  const created = createStatementObject({
    statement: text,
    statementType: StatementType.question,
    parentId: isTop ? 'top' : root.parentId,
    topParentId: isTop ? undefined : root.topParentId,
    parents: isTop ? [] : root.parents,
    parentAccessScope: root.accessScope,
    creatorId: identity.uid,
    creator: authorOf(identity, root),
    sourceApp: SourceApp.SIGN,
  });
  if (!created) throw new Error('The question could not be built');
  if (isTop) created.topParentId = created.statementId;
  if (root.accessScope !== undefined) created.accessScope = root.accessScope;

  transaction.set(statementsOf(db).doc(created.statementId), created);
  transaction.update(statementsOf(db).doc(root.statementId), {
    parentId: created.statementId,
    parents: [...(root.parents ?? []), created.statementId],
    ...(isTop && { topParentId: created.statementId }),
    // As Sign's home makes them: a document under a question is one of its options
    ...(root.statementType === StatementType.document && { statementType: StatementType.option, isDocument: true }),
    lastUpdate: Date.now(),
  });

  return created;
}

/** A new document under the question: a draft its author alone sees and edits. */
export function buildDraftDocument(
  question: Statement,
  root: FamilyDocument,
  identity: ParticipantIdentity,
  title: string,
): FamilyDocument {
  const member = createStatementObject({
    statement: title,
    statementType: StatementType.option,
    parentId: question.statementId,
    topParentId: childTopParentId(question),
    parents: [...(question.parents ?? []), question.statementId],
    parentAccessScope: question.accessScope,
    creatorId: identity.uid,
    creator: authorOf(identity, root),
    hide: true,
    sourceApp: SourceApp.SIGN,
  });
  if (!member) throw new Error('The document could not be built');

  return {
    ...member,
    isDocument: true,
    researchFirstDocumentId: root.statementId,
    researchIsDraft: true,
    // The normal editor works on a draft: it is not in Research Mode yet, and hidden.
    signSettings: { ...(root.signSettings ?? {}), researchMode: false, isHidden: true },
  };
}

/** The official paragraphs of a document, in order: its text as it stands now. */
export async function readOfficialParagraphs(
  db: Firestore,
  documentId: string,
  limit: number = MAX_COPIED_PARAGRAPHS
): Promise<Statement[]> {
  const snapshot = await statementsOf(db)
    .where('parentId', '==', documentId)
    .where('doc.isOfficialParagraph', '==', true)
    .orderBy('doc.order', 'asc')
    .limit(limit)
    .get();

  return snapshot.docs.map((doc) => doc.data() as Statement).filter((paragraph) => paragraph.hide !== true);
}

/** The text and order only: votes, wordings and arguments stay with the original. */
export function copyParagraphs(
  paragraphs: readonly Statement[],
  member: FamilyDocument,
  root: FamilyDocument,
  identity: ParticipantIdentity
): Statement[] {
  return paragraphs.flatMap((paragraph, order) => {
    const copy = createParagraphChildStatement({
      content: paragraph.statement,
      host: { statementId: member.statementId, topParentId: member.statementId, accessScope: member.accessScope },
      creator: authorOf(identity, root),
      creatorId: identity.uid,
      order,
      blockType: paragraph.blockType ?? paragraph.doc?.paragraphType ?? ParagraphType.paragraph,
      isOfficial: true,
      sourceApp: SourceApp.SIGN,
      ...(paragraph.doc?.listType !== undefined && { listType: paragraph.doc.listType }),
      ...(paragraph.doc?.contentHtml !== undefined && { contentHtml: paragraph.doc.contentHtml }),
      ...(paragraph.doc?.imageUrl !== undefined && { imageUrl: paragraph.doc.imageUrl }),
      ...(paragraph.doc?.imageAlt !== undefined && { imageAlt: paragraph.doc.imageAlt }),
      ...(paragraph.doc?.imageCaption !== undefined && { imageCaption: paragraph.doc.imageCaption }),
    });
    if (!copy) return [];
    copy.consensus = 1;

    return [copy];
  });
}

/** What a published document takes from the first one: its settings, Research Mode on. */
export function publishedSettings(root: FamilyDocument): Record<string, unknown> {
  return { ...(root.signSettings ?? {}), researchMode: true };
}

export function documentRef(db: Firestore, documentId: string): DocumentReference {
  return statementsOf(db).doc(documentId);
}

export interface FamilyWriter {
  db: Firestore;
  identity: ParticipantIdentity;
  family: DocumentFamily;
  /** The document named in the request. */
  member: FamilyDocument;
}

/**
 * Whoever may write in a document may suggest another one for its question.
 * The rights are those of the first document; a draft only its author opens.
 */
export async function openFamilyForWriting(request: NextRequest, documentId: string): Promise<FamilyWriter | NextResponse> {
  if (!documentId || documentId.includes('/')) return refuse(STATUS.NOT_FOUND, 'Not found');
  const db = getFirestoreAdmin();
  const family = await readFamily(db, documentId);
  const member = family?.documents.find(({ statementId }) => statementId === documentId);
  if (!family || !member) return refuse(STATUS.NOT_FOUND, 'Not found');

  const identity = await getParticipantIdentity(request);
  const rootId = family.root.statementId;
  const denied =
    (await denyWithoutDocumentAccess(db, documentId, identity)) ?? (await denyResearchWrite(db, rootId, identity));
  if (denied || !identity) return denied ?? refuse(STATUS.UNAUTHORIZED, 'Sign in with Google to interact');

  return { db, identity, family, member };
}

/** The start of a document, for the AI to word its question. */
export async function documentExcerpt(db: Firestore, documentId: string): Promise<string> {
  const text = (await readOfficialParagraphs(db, documentId)).map(({ statement }) => plainText(statement)).join('\n');

  return text.slice(0, EXCERPT_LENGTH);
}
