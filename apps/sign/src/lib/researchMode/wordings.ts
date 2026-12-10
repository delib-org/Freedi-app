import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { Collections, isScoredArgument, ResearchFacet, Statement, StatementType } from '@freedi/shared-types';

/** Values in one Firestore `in` filter. */
const IN_LIMIT = 30;

export interface VoteDoc {
  statementId: string;
  evaluatorId: string;
  evaluation: number;
  source?: string;
  isResearcher?: boolean;
  facet?: ResearchFacet;
  wordingId?: string;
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
      .filter((argument) => isScoredArgument(argument) && argument.hide !== true)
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

type Votes = Collections.evaluations | Collections.researchExaminations;

export async function readVotes(
  db: Firestore,
  collection: Votes,
  statementIds: string[]
): Promise<VoteDoc[]> {
  const chunks: string[][] = [];
  for (let start = 0; start < statementIds.length; start += IN_LIMIT) {
    chunks.push(statementIds.slice(start, start + IN_LIMIT));
  }
  const snapshots = await Promise.all(
    chunks.map((ids) =>
      db.collection(collection).where('statementId', 'in', ids).get()
    )
  );

  return snapshots.flatMap(({ docs }) => docs.map((doc) => doc.data() as VoteDoc));
}

/** Whether someone other than its author evaluated the wording or argued about it. */
export async function wasWordingTested(
  transaction: Transaction,
  db: Firestore,
  wording: Statement
): Promise<boolean> {
  const { statementId, creatorId } = wording;
  const [votes, below] = await Promise.all([
    transaction.get(
      db.collection(Collections.evaluations).where('statementId', '==', statementId)
    ),
    transaction.get(
      db
        .collection(Collections.statements)
        .where('parents', 'array-contains', statementId)
        .where('statementType', '==', StatementType.evidence)
    ),
  ]);

  return (
    votes.docs.some((doc) => (doc.data() as VoteDoc).evaluatorId !== creatorId) ||
    below.docs.some((doc) => {
      const argument = doc.data() as Statement;

      return (
        // What came along was not said of this wording
        isScoredArgument(argument) &&
        argument.researchCarriedFrom === undefined &&
        argument.hide !== true &&
        argument.creatorId !== creatorId
      );
    })
  );
}
