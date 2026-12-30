/**
 * One person's vote and the counters it moves, written together. The old vote
 * is read inside the transaction, so two requests sent at once count once.
 */
import type { DocumentData, Firestore, UpdateData } from 'firebase-admin/firestore';
import { Collections } from '@freedi/shared-types';

interface VoteTarget {
  db: Firestore;
  evaluationId: string;
  statementId: string;
}

/** The change to the statement when a vote goes from one value to another; 0 is no vote. */
export type CounterChange = (
  previous: number,
  next: number,
  statement: DocumentData | undefined
) => UpdateData<DocumentData>;

const refsOf = ({ db, evaluationId, statementId }: VoteTarget) => ({
  vote: db.collection(Collections.evaluations).doc(evaluationId),
  statement: db.collection(Collections.statements).doc(statementId),
});

/** @returns the vote it replaced, or null when there was none. */
export function castVote(
  target: VoteTarget,
  evaluation: DocumentData & { evaluation: number },
  change: CounterChange
): Promise<number | null> {
  const { vote, statement } = refsOf(target);

  return target.db.runTransaction(async (transaction) => {
    const before = await transaction.get(vote);
    const statementSnap = await transaction.get(statement);
    const previous: number | null = before.exists ? before.data()?.evaluation || 0 : null;
    transaction.set(vote, evaluation);
    transaction.update(statement, change(previous ?? 0, evaluation.evaluation, statementSnap.data()));

    return previous;
  });
}

/** @returns the vote it took away, or null when there was none. */
export async function withdrawVote(target: VoteTarget, change: CounterChange): Promise<number | null> {
  const { vote, statement } = refsOf(target);
  // Marked in a write of its own, before the delete: the Firebase trigger reads
  // the mark off the deleted document and then leaves the counters to Sign.
  const isMarked = await target.db.runTransaction(async (transaction) => {
    const { exists } = await transaction.get(vote);
    if (exists) transaction.update(vote, { source: 'sign' });

    return exists;
  });
  if (!isMarked) return null;

  return target.db.runTransaction(async (transaction) => {
    const before = await transaction.get(vote);
    if (!before.exists) return null;
    const statementSnap = await transaction.get(statement);
    const previous: number = before.data()?.evaluation || 0;
    transaction.delete(vote);
    if (statementSnap.exists) transaction.update(statement, change(previous, 0, statementSnap.data()));

    return previous;
  });
}
