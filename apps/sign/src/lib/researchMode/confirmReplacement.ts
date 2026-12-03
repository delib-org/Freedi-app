/** Make a wording that met the conditions the text of its paragraph. */
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import {
  AuditAction,
  Collections,
  isEarlierWording,
  isEligibleToReplace,
  isResearchModeOn,
  isUsedOutsideMode,
  PendingReplacement,
  ReplacementQueueStatus,
  ResearchModeJob,
  ResearchReplacementState,
  resolveResearchModeAdvanced,
  Statement,
  StatementType,
} from '@freedi/shared-types';
import { executeReplacement } from '@/controllers/versionControl/executeReplacement';
import { logAudit } from '@/lib/utils/versionControlHelpers';
import { logError } from '@/lib/utils/errorHandling';
import { Refusal, ResearchWriter, STATUS } from './access';
import { requestJob } from './jobs';

const NOT_ELIGIBLE = 'The conditions are no longer met';
const STUCK_AFTER_MS = 5 * 60 * 1000;
const STILL_UPDATING = 'The scores are still being updated. Try again in a moment.';

/** Proposals are plain text; paragraphs are HTML. */
export function toParagraphText(proposal: string): string {
  return proposal
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '<br>');
}

/** The scores count everything, and no other proposal is ahead or new. */
async function checkNothingChanged(
  transaction: Transaction,
  db: Firestore,
  paragraph: Statement,
  state: ResearchReplacementState,
  stuck: ResearchModeJob[]
): Promise<void> {
  const { paragraphId, documentId, candidateId } = state;
  const statements = db.collection(Collections.statements);
  const [options, evidence] = await Promise.all([
    transaction.get(
      statements.where('parentId', '==', paragraphId).where('statementType', '==', StatementType.option)
    ),
    transaction.get(
      statements
        .where('parents', 'array-contains', paragraphId)
        .where('statementType', '==', StatementType.evidence)
    ),
  ]);
  const all = options.docs.map((doc) => doc.data() as Statement);
  const candidate = all.find(({ statementId }) => statementId === candidateId);
  // Also after one was hidden or shown again
  const hasOther = all.some(
    (option) =>
      option.hide !== true &&
      option.researchScore !== undefined &&
      option.statementId !== state.currentId &&
      !isEarlierWording(paragraph, option.statementId) &&
      !isUsedOutsideMode(paragraph, option) &&
      (option.createdAt > state.newestProposalAt ||
        option.researchScore.combined > (candidate?.researchScore?.combined ?? 0))
  );
  // Every vote and argument asks for a job, which stays until it is done
  const jobIds = [
    `document--${documentId}`,
    ...[paragraphId, ...options.docs.map(({ id }) => id)].map((id) => `wording--${id}`),
    ...evidence.docs.map(({ id }) => `argument--${id}`),
  ];
  const jobs = await Promise.all(
    jobIds.map((id) => transaction.get(db.collection(Collections.researchModeJobs).doc(id)))
  );
  const waiting = jobs.flatMap((job) => (job.data() as ResearchModeJob | undefined) ?? []);
  // Its run failed: ask once more
  stuck.push(...waiting.filter(({ requestedAt }) => Date.now() - requestedAt > STUCK_AFTER_MS));
  if (hasOther || waiting.length > 0) throw new Refusal(STATUS.CONFLICT, STILL_UPDATING);
}

/** @throws Refusal when the wording may not replace the current one now. */
export async function confirmReplacement(
  { db, place, identity }: ResearchWriter,
  wordingId: string
): Promise<number> {
  const paragraphId = place.paragraph.statementId;
  const { documentId } = place;
  const statements = db.collection(Collections.statements);
  const stateRef = db.collection(Collections.researchReplacements).doc(paragraphId);
  const now = Date.now();
  const outcome: { refusal?: Refusal } = {};
  const stuck: ResearchModeJob[] = [];
  const refuseWith = (message: string): never => {
    throw new Refusal(STATUS.CONFLICT, message);
  };

  const check = async (
    transaction: Transaction,
    paragraph: Statement,
    proposal: Statement,
    version: number
  ): Promise<Partial<Statement>> => {
    const [stateSnap, documentSnap] = await Promise.all([
      transaction.get(stateRef),
      transaction.get(statements.doc(documentId)),
    ]);
    const state = stateSnap.data() as ResearchReplacementState | undefined;
    const { signSettings } = (documentSnap.data() ?? {}) as {
      signSettings?: { researchModeAdvanced?: unknown; isFrozen?: boolean };
    };
    const advanced = resolveResearchModeAdvanced(signSettings?.researchModeAdvanced);
    const currentId = paragraph.researchCurrentWordingId ?? paragraphId;
    const isCandidate =
      state !== undefined &&
      state.candidateId === wordingId &&
      state.currentId === currentId &&
      state.currentText === paragraph.statement &&
      state.conditions === JSON.stringify(advanced) &&
      proposal.parentId === paragraphId &&
      proposal.statementType === StatementType.option &&
      proposal.hide !== true &&
      !isEarlierWording(paragraph, wordingId);
    if (
      !state ||
      !isCandidate ||
      !isResearchModeOn(signSettings) ||
      signSettings?.isFrozen === true ||
      !isEligibleToReplace(state, advanced.waitingPeriodDays, now)
    ) {
      return refuseWith(NOT_ELIGIBLE);
    }
    await checkNothingChanged(transaction, db, paragraph, state, stuck);

    const currentSnap = currentId === paragraphId ? null : await transaction.get(statements.doc(currentId));
    const current = currentSnap ? (currentSnap.data() as Statement | undefined) : paragraph;

    return {
      researchCurrentWordingId: wordingId,
      researchEarlierWordings: [
        ...(paragraph.researchEarlierWordings ?? []),
        {
          wordingId: currentId,
          text: paragraph.statement,
          replacedBy: wordingId,
          replacedAt: now,
          confirmedBy: identity.uid,
          version,
          probability: state.probability ?? 0,
          ...(current?.researchScore && { score: current.researchScore }),
          ...(proposal.researchScore && { newScore: proposal.researchScore }),
        },
      ],
    };
  };

  const proposal = (await statements.doc(wordingId).get()).data() as Statement | undefined;
  if (!proposal) throw new Refusal(STATUS.NOT_FOUND, 'Not found');
  const score = proposal.researchScore?.combined ?? 0;
  const queueItem: PendingReplacement = {
    queueId: `research_${wordingId}`,
    documentId,
    paragraphId,
    suggestionId: wordingId,
    currentText: place.paragraph.statement,
    proposedText: proposal.statement,
    consensus: score,
    consensusAtCreation: score,
    evaluationCount: proposal.evaluation?.numberOfEvaluators ?? 0,
    createdAt: now,
    creatorId: proposal.creatorId,
    status: ReplacementQueueStatus.approved,
  };
  const result = await executeReplacement({
    db,
    queueItem,
    userId: identity.uid,
    research: {
      toParagraphText,
      check: async (...args) => {
        outcome.refusal = undefined;
        stuck.length = 0;
        try {
          return await check(...args);
        } catch (error) {
          // executeReplacement answers with a message only; keep the status
          if (error instanceof Refusal) outcome.refusal = error;
          throw error;
        }
      },
    },
  });
  for (const { kind, targetId, admitProposals } of stuck) {
    await requestJob(db, kind, targetId, admitProposals);
  }
  if (outcome.refusal) throw outcome.refusal;
  if (!result.success || result.newVersion === undefined) {
    throw new Error(result.error ?? 'The replacement failed');
  }

  await requestJob(db, 'wording', wordingId);
  try {
    await logAudit(db, {
      documentId,
      paragraphId,
      userId: identity.uid,
      action: AuditAction.approval_granted,
      metadata: { consensus: score, toVersion: result.newVersion },
    });
  } catch (error) {
    logError(error, { operation: 'researchMode.auditReplacement', paragraphId, userId: identity.uid });
  }

  return result.newVersion;
}
