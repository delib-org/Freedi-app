import type { Firestore } from 'firebase-admin/firestore';
import { Collections, isResearchArgument, Statement, StatementType } from '@freedi/shared-types';

/** Values in one Firestore `in` filter. */
const IN_LIMIT = 30;

export interface VoteDoc {
  statementId: string;
  evaluatorId: string;
  evaluation: number;
  researchVote?: boolean;
  source?: string;
}

/** Arguments below a wording; a deleted one hides what is under it. */
export async function readArguments(db: Firestore, wordingId: string): Promise<Statement[]> {
  const snapshot = await db
    .collection(Collections.statements)
    .where('parents', 'array-contains', wordingId)
    .where('statementType', '==', StatementType.evidence)
    .get();
  const live = new Map(
    snapshot.docs
      .map((doc) => doc.data() as Statement)
      .filter((argument) => isResearchArgument(argument) && argument.hide !== true)
      .map((argument) => [argument.statementId, argument])
  );
  const isConnected = (argument: Statement): boolean => {
    const seen = new Set<string>();
    let current: Statement | undefined = argument;
    while (current && current.parentId !== wordingId && !seen.has(current.statementId)) {
      seen.add(current.statementId);
      current = live.get(current.parentId);
    }

    return current?.parentId === wordingId;
  };

  return Array.from(live.values()).filter(isConnected);
}

export async function readVotes(db: Firestore, statementIds: string[]): Promise<VoteDoc[]> {
  const chunks: string[][] = [];
  for (let start = 0; start < statementIds.length; start += IN_LIMIT) {
    chunks.push(statementIds.slice(start, start + IN_LIMIT));
  }
  const snapshots = await Promise.all(
    chunks.map((ids) =>
      db.collection(Collections.evaluations).where('statementId', 'in', ids).get()
    )
  );

  return snapshots.flatMap(({ docs }) => docs.map((doc) => doc.data() as VoteDoc));
}

/** Whether someone other than its author evaluated the wording or argued about it. */
export async function wasWordingTested(db: Firestore, wording: Statement): Promise<boolean> {
  const { statementId, creatorId } = wording;
  const [votes, argumentsBelow] = await Promise.all([
    readVotes(db, [statementId]),
    readArguments(db, statementId),
  ]);

  return (
    votes.some(({ evaluatorId }) => evaluatorId !== creatorId) ||
    argumentsBelow.some((argument) => argument.creatorId !== creatorId)
  );
}
