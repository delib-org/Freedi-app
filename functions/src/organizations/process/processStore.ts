import { HttpsError } from 'firebase-functions/v2/https';
import type { DocumentReference, Transaction } from 'firebase-admin/firestore';
import { safeParse } from 'valibot';
import {
	Collections,
	STUDIO_PROCESS_MAX_ACTIVITIES_PER_PROCESS,
	STUDIO_PROCESS_MAX_DOC_BYTES,
	STUDIO_PROCESS_MAX_STAGES,
	StudioProcessSchema,
	flattenActivityIds,
	getStudioProcessDocId,
	reconcileProcess,
	type StudioProcess,
} from '@freedi/shared-types';
import { db } from '../../db';
import { logError } from '../../utils/errorHandling';
import type { ProcessAnchor } from './processAccess';

/**
 * Reading and writing `studioProcesses/{organizationId}--{processId}`.
 *
 * The one rule of this file: a process is never written from what a client
 * sent. Every write reads the stored document inside a transaction, runs
 * `reconcileProcess` on it (which also materializes a legacy process and folds
 * in activities nobody placed yet), applies one change, and bumps `version`.
 */

export function processRef(organizationId: string, processId: string): DocumentReference {
	return db
		.collection(Collections.studioProcesses)
		.doc(getStudioProcessDocId(organizationId, processId));
}

/** Every process document of an organization (a single-field query: no index). */
export async function listOrgProcesses(organizationId: string): Promise<StudioProcess[]> {
	const snap = await db
		.collection(Collections.studioProcesses)
		.where('organizationId', '==', organizationId)
		.get();

	return snap.docs.map((doc) => doc.data() as StudioProcess);
}

/** Whether a process other than `exceptProcessId` references the activity. */
export function isReferencedElsewhere(
	processes: readonly StudioProcess[],
	activityId: string,
	exceptProcessId: string,
): boolean {
	return processes.some(
		(process) => process.processId !== exceptProcessId && process.activityIds.includes(activityId),
	);
}

/**
 * The document that is about to be stored: bookkeeping refreshed, size and
 * shape checked. Throws rather than store something the client could not read
 * back (the schema is the contract) or something past the size ceiling.
 */
export function finalizeProcess(draft: StudioProcess, now: number): StudioProcess {
	if (draft.stages.length > STUDIO_PROCESS_MAX_STAGES) {
		throw new HttpsError('resource-exhausted', 'This process has too many stages');
	}
	const activityIds = flattenActivityIds(draft.stages);
	if (activityIds.length > STUDIO_PROCESS_MAX_ACTIVITIES_PER_PROCESS) {
		throw new HttpsError('resource-exhausted', 'This process has too many activities');
	}

	// JSON round trip: Firestore rejects `undefined`, and the byte count is the
	// one the ceiling is defined on.
	const serialized = JSON.stringify({
		...draft,
		activityIds,
		lastUpdate: now,
		version: draft.version + 1,
	});
	if (Buffer.byteLength(serialized, 'utf8') > STUDIO_PROCESS_MAX_DOC_BYTES) {
		throw new HttpsError('resource-exhausted', 'This process is too large to save');
	}
	const clean: unknown = JSON.parse(serialized);

	const parsed = safeParse(StudioProcessSchema, clean);
	if (!parsed.success) {
		logError(new Error('Process failed its own schema before write'), {
			operation: 'studioProcess.finalizeProcess',
			metadata: {
				processDocId: draft.processDocId,
				issue: parsed.issues[0]?.message,
				path: parsed.issues[0]?.path?.map((part) => String(part.key)).join('.'),
			},
		});
		throw new HttpsError('failed-precondition', 'This process cannot be saved as it is');
	}

	return parsed.output;
}

/** The process as it reads now (stored + reconciled), outside any transaction. For previews and pre-checks. */
export async function readReconciled(anchor: ProcessAnchor): Promise<StudioProcess> {
	const snap = await processRef(anchor.organizationId, anchor.processId).get();

	return reconcileProcess(snap.exists ? (snap.data() as StudioProcess) : null, {
		top: anchor.top,
		children: anchor.children,
		link: anchor.link,
	});
}

export interface MutateOptions<TResult> {
	/** Mutates the reconciled draft in place; throws an HttpsError to refuse. */
	mutate: (draft: StudioProcess) => TResult;
	/** Extra writes that must land in the same commit as the process. */
	alsoWrite?: (tx: Transaction, next: StudioProcess) => void;
	/** Return false to leave the stored document alone (an idempotent no-op). */
	shouldWrite?: (result: TResult) => boolean;
	now: number;
}

/**
 * One process write: read, reconcile, apply, bump `version`, store.
 * The callback may run again if the transaction is retried, so `mutate` must
 * only touch the draft it is handed.
 */
export async function mutateProcess<TResult>(
	anchor: ProcessAnchor,
	options: MutateOptions<TResult>,
): Promise<{ process: StudioProcess; result: TResult }> {
	const ref = processRef(anchor.organizationId, anchor.processId);

	return db.runTransaction(async (tx) => {
		const snap = await tx.get(ref);
		const stored = snap.exists ? (snap.data() as StudioProcess) : null;
		const draft: StudioProcess = structuredClone(
			reconcileProcess(stored, {
				top: anchor.top,
				children: anchor.children,
				link: anchor.link,
			}),
		);
		const result = options.mutate(draft);
		if (options.shouldWrite && !options.shouldWrite(result)) return { process: draft, result };
		const next = finalizeProcess(draft, options.now);
		tx.set(ref, next);
		options.alsoWrite?.(tx, next);

		return { process: next, result };
	});
}
