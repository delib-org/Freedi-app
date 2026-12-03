import type { Firestore, Transaction } from 'firebase-admin/firestore';
import {
  BETA_PRIOR_VALIDITY,
  Collections,
  createStatementObject,
  DialogicType,
  EvidenceStatus,
  isResearchArgument,
  ResearchPlace,
  SourceApp,
  Statement,
  StatementType,
} from '@freedi/shared-types';
import { getAnonymousDisplayName } from '@/lib/utils/user';
import { ParticipantIdentity } from '@/lib/auth/requestIdentity';
import { Refusal, STATUS } from './access';

export const ARGUMENT_LIMITS = {
  MIN_LENGTH: 3,
  MAX_LENGTH: 2000,
  /** Per person under one parent: each argument costs an AI call. */
  MAX_PER_PARENT: 20,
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
  dialecticType: DialogicType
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
      displayName: identity.displayName ?? getAnonymousDisplayName(identity.uid),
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
  };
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
        .collection(Collections.evaluations)
        .where('statementId', '==', argumentId)
        .where('researchVote', '==', true)
        .limit(1)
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

  return !votes.empty || hasReply;
}
