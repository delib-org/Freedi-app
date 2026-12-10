import type { Firestore, Transaction } from 'firebase-admin/firestore';
import {
  BETA_PRIOR_VALIDITY,
  Collections,
  createStatementObject,
  DialogicType,
  EvidenceStatus,
  isEarlierWording,
  isResearchArgument,
  isResearchPart,
  isResearchQuestion,
  isScoredArgument,
  ResearchLink,
  ResearchPlace,
  SourceApp,
  Statement,
  StatementType,
} from '@freedi/shared-types';
import { ParticipantIdentity } from '@/lib/auth/requestIdentity';
import { Refusal, STATUS } from './access';
import { storedName } from './names';

export const ARGUMENT_LIMITS = {
  MIN_LENGTH: 3,
  MAX_LENGTH: 2000,
  MAX_URL: 500,
  /** Per person under one wording, edited and deleted ones included: each costs an AI call. */
  MAX_PER_WORDING: 60,
  /** Replies to replies: every level is read on every request below it. */
  MAX_DEPTH: 10,
} as const;

export function readText(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < ARGUMENT_LIMITS.MIN_LENGTH || text.length > ARGUMENT_LIMITS.MAX_LENGTH) {
    throw new Refusal(
      STATUS.BAD_REQUEST,
      `An argument has ${ARGUMENT_LIMITS.MIN_LENGTH} to ${ARGUMENT_LIMITS.MAX_LENGTH} characters`
    );
  }

  return text;
}

/** A question, a premise or a consequence; undefined: an argument. */
export function readLink(value: unknown): ResearchLink | undefined {
  if (value === undefined) return undefined;
  const link = Object.values(ResearchLink).find((each) => each === value && each !== ResearchLink.note);
  if (!link) throw new Refusal(STATUS.BAD_REQUEST, 'Choose question, premise or consequence');

  return link;
}

export function readPolarity(value: unknown): DialogicType {
  if (value === DialogicType.strengthen || value === DialogicType.critique) return value;
  throw new Refusal(STATUS.BAD_REQUEST, 'Choose strengthen or critique');
}

/** An optional web address where others can check the argument. */
export function readSourceUrl(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const text = typeof value === 'string' ? value.trim() : '';
  const url = URL.canParse(text) ? new URL(text) : null;
  const isWeb = url?.protocol === 'https:' || url?.protocol === 'http:';
  // A name and password in an address belong to nobody else's screen
  if (!url || !isWeb || url.username || url.password || url.href.length > ARGUMENT_LIMITS.MAX_URL) {
    throw new Refusal(STATUS.BAD_REQUEST, 'The source must be a web address');
  }

  return url.href;
}

/** Body of a request, or an empty one when it is not a JSON object. */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);

  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
}

/** For what is about the whole document: it is its own paragraph. */
export function placeOfDocument(document: Statement, documentId: string): ResearchPlace {
  // As proposals have it, also in a document inside a group: deleting a person's data reads it
  const self = { ...document, statementId: documentId, topParentId: documentId };

  return { document: self, documentId, paragraph: self, wording: self, node: self, isEarlier: false, isCurrent: true };
}

type Author = Pick<ParticipantIdentity, 'uid' | 'displayName'>;

function buildEvidence(parent: Statement, place: ResearchPlace, author: Author, text: string): Statement {
  const argument = createStatementObject({
    statement: text,
    statementType: StatementType.evidence,
    parentId: parent.statementId,
    topParentId: place.paragraph.topParentId || place.documentId,
    // The whole path: the score reads a wording's arguments by it.
    parents: Array.from(
      new Set([
        ...(place.paragraph.parents ?? []),
        place.documentId,
        place.paragraph.statementId,
        place.wording.statementId,
        ...(parent.parents ?? []),
        parent.statementId,
      ])
    ),
    parentAccessScope: parent.accessScope,
    creatorId: author.uid,
    creator: {
      uid: author.uid,
      displayName: storedName(place, author),
      email: '',
      photoURL: '',
      isAnonymous: false,
    },
    sourceApp: SourceApp.SIGN,
  });
  if (!argument) throw new Error('Could not build the argument');

  return {
    ...argument,
    researchValidity: BETA_PRIOR_VALIDITY,
    researchDocumentId: place.documentId,
  };
}

export function buildArgument(
  parent: Statement,
  place: ResearchPlace,
  author: Author,
  text: string,
  dialecticType: DialogicType,
  sourceUrl?: string
): Statement {
  return {
    ...buildEvidence(parent, place, author, text),
    dialecticType,
    evidenceStatus: EvidenceStatus.pending,
    ...(sourceUrl && { researchSourceUrl: sourceUrl }),
  };
}

/** A question or a remark about the whole document. */
export function buildDocumentItem(
  document: Statement,
  documentId: string,
  author: Author,
  text: string,
  link: ResearchLink.question | ResearchLink.note
): Statement {
  return { ...buildEvidence(document, placeOfDocument(document, documentId), author, text), evidenceStatus: EvidenceStatus.scored, researchLink: link };
}

/** A question, a premise or a consequence. No AI scores it: it has no side. */
export function buildClaim(
  parent: Statement,
  place: ResearchPlace,
  author: Author,
  text: string,
  link: ResearchLink
): Statement {
  return {
    ...buildEvidence(parent, place, author, text),
    evidenceStatus: EvidenceStatus.scored,
    researchLink: link,
    ...(link !== ResearchLink.question && { researchPartOf: [parent.statementId] }),
  };
}

/** @throws Refusal when nothing of the kind may be added there. */
export function checkMayAdd(parent: Statement, link: ResearchLink | undefined): void {
  const isWrong =
    isResearchQuestion(parent) ||
    parent.researchLink === ResearchLink.note ||
    (link === ResearchLink.question && isResearchPart(parent)) ||
    (link !== undefined && link !== ResearchLink.question && isResearchArgument(parent));
  if (isWrong) throw new Refusal(STATUS.BAD_REQUEST, 'It cannot be added here');
}

/** @throws Refusal when the person has too many arguments here, or the thread is too deep. */
export async function checkLimits(
  transaction: Transaction,
  db: Firestore,
  place: ResearchPlace,
  parent: Statement,
  uid: string
): Promise<void> {
  await checkNotReplaced(transaction, db, place);
  const { statementId: wordingId } = place.wording;
  const rootId = place.part?.statementId ?? wordingId;
  const path = [...(parent.parents ?? []), parent.statementId];
  const depth = isResearchArgument(parent)
    ? path.length - 1 - path.indexOf(rootId)
    : 0;
  if (depth >= ARGUMENT_LIMITS.MAX_DEPTH) {
    throw new Refusal(STATUS.CONFLICT, 'This discussion is already too deep');
  }

  // In the transaction, so requests sent together count each other
  const snapshot = await transaction.get(
    db
      .collection(Collections.statements)
      .where('parents', 'array-contains', rootId)
      .where('statementType', '==', StatementType.evidence)
  );
  const own = snapshot.docs.filter((doc) => {
    const { creatorId, researchCarriedFrom } = doc.data() as Statement;

    return creatorId === uid && researchCarriedFrom === undefined;
  });
  if (own.length >= ARGUMENT_LIMITS.MAX_PER_WORDING) {
    throw new Refusal(STATUS.CONFLICT, 'You have too many arguments here');
  }
}

/** @throws Refusal when its wording was replaced meanwhile. */
export async function checkNotReplaced(transaction: Transaction, db: Firestore, place: ResearchPlace): Promise<void> {
  const paragraph = await readLive(transaction, db, place.paragraph.statementId);
  if (isEarlierWording(paragraph, place.wording.statementId)) {
    throw new Refusal(STATUS.CONFLICT, 'This wording was replaced');
  }
}

/** Where an argument is added. The text a paragraph has stays, even when its proposal is hidden. */
export async function readParent(
  transaction: Transaction,
  db: Firestore,
  place: ResearchPlace,
  parentId: string
): Promise<Statement> {
  if (!place.isCurrent || place.wording.statementId !== parentId) return readLive(transaction, db, parentId);
  const snapshot = await transaction.get(db.collection(Collections.statements).doc(parentId));
  if (!snapshot.exists) throw new Refusal(STATUS.NOT_FOUND, 'Not found');

  return snapshot.data() as Statement;
}

/** @throws Refusal when it is gone. Reading it makes a concurrent change retry. */
export async function readLive(
  transaction: Transaction,
  db: Firestore,
  statementId: string
): Promise<Statement> {
  const snapshot = await transaction.get(db.collection(Collections.statements).doc(statementId));
  const statement = snapshot.data() as Statement | undefined;
  if (!statement || statement.hide === true) throw new Refusal(STATUS.NOT_FOUND, 'Not found');

  return statement;
}

const EVEN = 0.5;

/** Whether the critique that a carried one repeats stands on the earlier text. */
export async function stoodBefore(transaction: Transaction, db: Firestore, carried: Statement): Promise<boolean> {
  const originalId = carried.researchCarriedFrom;
  if (!originalId) return false;
  const original = (await transaction.get(db.collection(Collections.statements).doc(originalId))).data() as
    | Statement
    | undefined;

  return original !== undefined && original.hide !== true && (original.researchValidity?.stands ?? EVEN) > EVEN;
}

/** Whether someone examined the argument or answered it. */
export async function wasTested(
  transaction: Transaction,
  db: Firestore,
  argumentId: string
): Promise<boolean> {
  const [votes, replies] = await Promise.all([
    transaction.get(
      db
        .collection(Collections.researchExaminations)
        .where('statementId', '==', argumentId)
    ),
    transaction.get(
      db
        .collection(Collections.statements)
        .where('parentId', '==', argumentId)
        .where('statementType', '==', StatementType.evidence)
    ),
  ]);
  const hasReply = replies.docs.some((doc) => {
    const reply = doc.data() as Statement;

    return isScoredArgument(reply) && reply.hide !== true;
  });

  // "Cannot judge" (0) is not a test
  return votes.docs.some((doc) => doc.data().evaluation !== 0) || hasReply;
}
