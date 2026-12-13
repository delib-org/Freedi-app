import { getFirestore, type Query } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { Collections, StatementType, type Statement } from '@freedi/shared-types';
import { findUnprocessed, markProcessed } from '../liveSynth/processedMarker';
import { loadSynthesisSettingsFromStatement } from '../pipeline/loadSynthesisSettings';
import { enqueueItem, ensureQueueRun } from '../queue/enqueue';

/**
 * Safety net for the live-synth create trigger.
 *
 * The trigger runs once per option. If its instance dies, the option's only look
 * is lost: on 2026-12-13, out-of-memory kills cost 26 of 38 new answers on one
 * question theirs, and no synthesis was ever made. The re-judge sweep does not
 * help there, because it discovers questions through their existing syntheses.
 *
 * Each run reads the statements created since the last one, keeps the options
 * live synthesis should have handled, and queues those without a processed
 * marker. The queue worker then runs the normal pipeline with its own judges,
 * retries and membership guards, so a redundant re-run changes nothing.
 */

const MINUTE_MS = 60_000;
/** Time the live trigger gets to finish before an option counts as missed. */
export const GRACE_MS = 3 * MINUTE_MS;
/** Re-read margin for `createdAt` stamped by a slow or late client. */
export const OVERLAP_MS = 5 * MINUTE_MS;
/** How far back to look on the first run or after an outage of this job. */
export const MAX_LOOKBACK_MS = 24 * 60 * MINUTE_MS;
export const PAGE_SIZE = 500;
export const MAX_PAGES_PER_RUN = 4;

const STATE_COLLECTION = 'synthesisSweepState';
const STATE_DOC = 'liveSynthRecovery';

export interface RecoverResult {
	scanned: number;
	requeued: number;
	failedQuestions: number;
}

interface ScanResult {
	statements: Statement[];
	/** Set when the page budget ran out before the end of the window. */
	truncatedAt: number | null;
}

function db() {
	return getFirestore();
}

function stateRef() {
	return db().collection(STATE_COLLECTION).doc(STATE_DOC);
}

async function loadScanFrom(now: number): Promise<number> {
	const oldest = now - MAX_LOOKBACK_MS;
	const snap = await stateRef().get();
	const scanFrom: unknown = snap.exists ? snap.data()?.scanFrom : undefined;

	return typeof scanFrom === 'number' ? Math.max(scanFrom, oldest) : oldest;
}

async function scanCreated(from: number, until: number): Promise<ScanResult> {
	const base: Query = db()
		.collection(Collections.statements)
		.where('createdAt', '>=', from)
		.where('createdAt', '<=', until)
		.orderBy('createdAt')
		.select(
			'statementId',
			'statementType',
			'parentId',
			'createdAt',
			'isCluster',
			'hide',
			'integratedOptions',
			'optedOutOfMerge',
		)
		.limit(PAGE_SIZE);

	const statements: Statement[] = [];
	let query = base;
	for (let page = 0; page < MAX_PAGES_PER_RUN; page++) {
		const snap = await query.get();
		statements.push(...snap.docs.map((doc) => doc.data() as Statement));
		if (snap.docs.length < PAGE_SIZE) return { statements, truncatedAt: null };
		query = base.startAfter(snap.docs[snap.docs.length - 1]);
	}

	return { statements, truncatedAt: statements[statements.length - 1].createdAt };
}

/** Same exclusions as `liveSynthOnOptionCreate`, plus options hidden since. */
export function shouldHaveBeenProcessed(statement: Statement): boolean {
	const optedOutOfMerge = (statement as unknown as Record<string, unknown>)['optedOutOfMerge'];

	return (
		statement.statementType === StatementType.option &&
		Boolean(statement.parentId) &&
		statement.parentId !== 'top' &&
		statement.isCluster !== true &&
		statement.hide !== true &&
		(statement.integratedOptions ?? []).length === 0 &&
		// false = the author accepted the foreground merge, which handles it.
		optedOutOfMerge !== false
	);
}

function groupByQuestion(options: Statement[]): Map<string, string[]> {
	const byQuestion = new Map<string, string[]>();
	for (const option of options) {
		const ids = byQuestion.get(option.parentId) ?? [];
		ids.push(option.statementId);
		byQuestion.set(option.parentId, ids);
	}

	return byQuestion;
}

async function recoverQuestion(questionId: string, optionIds: string[]): Promise<number> {
	// The queue worker ignores `enabled` (it also serves admin requests), so the
	// continuous-synthesis switch has to be honoured here.
	// Read here, not through `loadSynthesisSettings`: that one reports a failed
	// read as "disabled", which would drop these options for good.
	const question = await db().collection(Collections.statements).doc(questionId).get();
	if (!question.exists) return 0;
	if (!loadSynthesisSettingsFromStatement(question.data() as Statement).enabled) return 0;

	const missed = await findUnprocessed(optionIds);
	if (missed.length === 0) return 0;

	for (const optionId of missed) {
		await enqueueItem({ questionId, kind: 'process-option', optionId, forceProcess: false });
	}
	await ensureQueueRun(questionId, missed.length, 'selective');
	// Marked last: from here the queue owns the retries. A failure above leaves
	// them unmarked, and the next run queues the same item ids again.
	await Promise.all(missed.map((optionId) => markProcessed(optionId, 'recovered')));
	logger.warn('synthesis.recover: re-queued options the live trigger never finished', {
		questionId,
		requeued: missed.length,
		optionIds: missed,
	});

	return missed.length;
}

export async function recoverMissedOptions(now: number = Date.now()): Promise<RecoverResult> {
	const from = await loadScanFrom(now);
	const until = now - GRACE_MS;
	const { statements, truncatedAt } = await scanCreated(from, until);

	let requeued = 0;
	let failedQuestions = 0;
	for (const [questionId, optionIds] of groupByQuestion(
		statements.filter(shouldHaveBeenProcessed),
	)) {
		try {
			requeued += await recoverQuestion(questionId, optionIds);
		} catch (error) {
			failedQuestions++;
			logger.warn('synthesis.recover: question failed, will retry next run', {
				questionId,
				error: error instanceof Error ? error.message : String(error),
			});
		}
	}

	// A failed question holds the window open, bounded by MAX_LOOKBACK_MS. A
	// truncated scan resumes where it stopped, always at least 1 ms further on.
	if (failedQuestions === 0) {
		const scanFrom = truncatedAt === null ? until - OVERLAP_MS : Math.max(truncatedAt, from + 1);
		await stateRef().set({ scanFrom, lastRunAt: now });
	}

	return { scanned: statements.length, requeued, failedQuestions };
}
