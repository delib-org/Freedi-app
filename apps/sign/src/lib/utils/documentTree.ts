/**
 * Which document a statement belongs to, and which statements are documents.
 *
 * An admin route checks the caller's rights on a document the caller names, so
 * the thing it changes must be shown to belong to that document.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { Collections, Statement, StatementType } from '@freedi/shared-types';

/** A comment on a suggestion on a paragraph: the deepest thing Sign stores. */
const MAX_LEVELS_BELOW_DOCUMENT = 3;
const TOP = 'top';

type StoredStatement = Partial<Statement> & {
  /** Comments name their document and paragraph outright. */
  documentId?: string;
  paragraphId?: string;
};

async function readStatement(db: Firestore, statementId: string): Promise<StoredStatement | undefined> {
  const snapshot = await db.collection(Collections.statements).doc(statementId).get();

  return snapshot.exists ? (snapshot.data() as StoredStatement) : undefined;
}

/** Older documents keep their paragraphs inside themselves, not as statements. */
async function holdsParagraph(db: Firestore, documentId: string, paragraphId: string): Promise<boolean> {
  // The id `descriptionToParagraphs` gives a document that is only a description
  if (paragraphId === `${documentId}-description`) return true;
  const document = await readStatement(db, documentId);

  return document?.paragraphs?.some((paragraph) => paragraph.paragraphId === paragraphId) ?? false;
}

/** The statement is somewhere under the document. The document is not under itself. */
export async function isInDocument(db: Firestore, statementId: string, documentId: string): Promise<boolean> {
  if (statementId === documentId) return false;

  let id = statementId;
  for (let level = 0; level < MAX_LEVELS_BELOW_DOCUMENT; level++) {
    const statement = await readStatement(db, id);
    if (!statement) return holdsParagraph(db, documentId, id);
    if ([statement.parentId, statement.topParentId, statement.documentId].includes(documentId)) return true;
    if (!statement.parentId || statement.parentId === TOP) return false;
    id = statement.parentId;
  }

  return false;
}

/**
 * Something people wrote inside a document: a comment, a paragraph or a
 * suggestion. Its author owns the text, but is not the admin of a document.
 */
export async function isContribution(db: Firestore, statement: StoredStatement): Promise<boolean> {
  if (statement.isDocument === true) return false;
  if (statement.statementType === StatementType.statement || statement.statementType === StatementType.paragraph) {
    return true;
  }
  if (statement.doc?.isOfficialParagraph) return true;
  if (statement.statementType !== StatementType.option || !statement.parentId || statement.parentId === TOP) {
    return false;
  }

  const parent = await readStatement(db, statement.parentId);
  if (parent) {
    const isUnmarkedParagraph = parent.statementType === StatementType.option && parent.isDocument !== true;

    return isUnmarkedParagraph || parent.statementType === StatementType.paragraph || parent.doc?.isOfficialParagraph === true;
  }

  return Boolean(statement.topParentId) && holdsParagraph(db, statement.topParentId as string, statement.parentId);
}
