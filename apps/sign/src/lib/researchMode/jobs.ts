import { randomUUID } from 'node:crypto';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { Collections, ResearchModeJob, ResearchPlace } from '@freedi/shared-types';
import { logError } from '@/lib/utils/errorHandling';

type JobKind = ResearchModeJob['kind'];

function jobRef(db: Firestore, kind: JobKind, targetId: string) {
  return db.collection(Collections.researchModeJobs).doc(`${kind}--${targetId}`);
}

function newJob(kind: JobKind, targetId: string, admitProposals = false): ResearchModeJob {
  return { ...(admitProposals && { admitProposals }), kind, targetId, requestedAt: Date.now(), requestId: randomUUID() };
}

/** Ask the server to update scores, together with the write that changed them. */
export function queueJob(
  transaction: Transaction,
  db: Firestore,
  kind: JobKind,
  targetId: string
): void {
  transaction.set(jobRef(db, kind, targetId), newJob(kind, targetId));
}

/** New scores for the wording; for every wording that shares the part it is in. */
export function queueScores(transaction: Transaction, db: Firestore, place: ResearchPlace): void {
  for (const wordingId of place.part?.researchPartOf ?? [place.wording.statementId]) {
    queueJob(transaction, db, 'wording', wordingId);
  }
}

/**
 * The same after a write that is already stored. A failure must not report that
 * write as failed: the next change to the wording updates its score anyway.
 */
export async function requestJob(
  db: Firestore,
  kind: JobKind,
  targetId: string,
  admitProposals = false
): Promise<void> {
  try {
    await jobRef(db, kind, targetId).set(newJob(kind, targetId, admitProposals));
  } catch (error) {
    logError(error, { operation: 'researchMode.requestJob', metadata: { kind, targetId } });
  }
}
