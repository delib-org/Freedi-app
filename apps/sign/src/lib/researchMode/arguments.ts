import type { Firestore, Transaction } from 'firebase-admin/firestore';
import {
  BETA_PRIOR_VALIDITY,
  Collections,
  createStatementObject,
  DialogicType,
  EvidenceStatus,
  isEarlierWording,
  isResearchArgument,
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

export function buildArgument(
  parent: Statement,
  place: ResearchPlace,
  identity: ParticipantIdentity,
  text: string,
  dialecticType: DialogicType,
  sourceUrl?: string
): Statement {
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
    creatorId: identity.uid,
    creator: {
      uid: identity.uid,
      displayName: storedName(place, identity),
      email: '',
      photoURL: '',
      isAnonymous: false,
    },
    sourceApp: SourceApp.SIGN,
  });
  if (!argument) throw new Error('Could not build the argument');

  return {
    ...argument,
    dialecticType,
    evidenceStatus: EvidenceStatus.pending,
    researchValidity: BETA_PRIOR_VALIDITY,
    researchDocumentId: place.documentId,
    ...(sourceUrl && { researchSourceUrl: sourceUrl }),
  };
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
  const depth = isResearchArgument(parent)
    ? (parent.parents ?? []).length - (parent.parents ?? []).indexOf(wordingId)
    : 0;
  if (depth >= ARGUMENT_LIMITS.MAX_DEPTH) {
    throw new Refusal(STATUS.CONFLICT, 'This discussion is already too deep');
  }

  // In the transaction, so requests sent together count each other
  const snapshot = await transaction.get(
    db
      .collection(Collections.statements)
      .where('parents', 'array-contains', wordingId)
      .where('statementType', '==', StatementType.evidence)
  );
  const own = snapshot.docs.filter((doc) => (doc.data() as Statement).creatorId === uid);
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

    return isResearchArgument(reply) && reply.hide !== true;
  });

  // "Cannot judge" (0) is not a test
  return votes.docs.some((doc) => doc.data().evaluation !== 0) || hasReply;
}
