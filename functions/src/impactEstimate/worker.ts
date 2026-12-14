import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import {
	Collections,
	IMPACT_ESTIMATES_COLLECTION,
	IMPACT_ESTIMATE_HISTORY_SUBCOLLECTION,
	impactEstimateSettingsOf,
	impactTextKey,
} from '@freedi/shared-types';
import type { ImpactEstimate, Statement } from '@freedi/shared-types';
import { getPack } from '@freedi/simulation-model';
import { logError } from '../utils/errorHandling';
import { writeModelGap } from './gapLog';
import { runEstimatePipeline } from './pipeline';
import type { PipelineDeps, PipelineOutcome } from './types';

/**
 * Answering one `pending` request in `impactEstimates/{proposalId}`: the
 * estimate is `ready` with all its fields, or `failed` with nothing else.
 *
 * Safe against its own writes (they are never `pending`), against a second
 * delivery of the same event, and against a newer request: the result is
 * written only while the document still holds the request it started from.
 */

const OPERATION = 'impactEstimate.answerEstimateRequest';

/**
 * `ignored`: not a request. `stale`: already answered or replaced. `dropped`: the proposal is
 * gone or hidden, or the feature is off. `superseded`: a newer request arrived meanwhile.
 */
export type WorkerResult = 'ready' | 'failed' | 'ignored' | 'stale' | 'dropped' | 'superseded';

export interface EstimateRequestEvent {
	proposalId: string;
	/** The document after the write; `undefined` when it was deleted. */
	request: ImpactEstimate | undefined;
	/** The document before the write. A `ready` one is the estimate an edit is replacing. */
	previous: ImpactEstimate | undefined;
}

interface Lesson {
	proposal: Statement;
	main: Statement;
	question: string;
}

function estimateRef(firestore: Firestore, proposalId: string): DocumentReference {
	return firestore.collection(IMPACT_ESTIMATES_COLLECTION).doc(proposalId);
}

function isSameRequest(current: ImpactEstimate | undefined, request: ImpactEstimate): boolean {
	return (
		current?.status === 'pending' &&
		current.textKey === request.textKey &&
		current.createdAt === request.createdAt
	);
}

/** The estimate an edit replaces is kept under `history/{createdAt}`. The same write twice is the same document. */
async function keepPreviousEstimate(
	firestore: Firestore,
	proposalId: string,
	previous: ImpactEstimate | undefined,
): Promise<void> {
	if (previous?.status !== 'ready') return;
	await estimateRef(firestore, proposalId)
		.collection(IMPACT_ESTIMATE_HISTORY_SUBCOLLECTION)
		.doc(String(previous.createdAt))
		.set({ ...previous });
}

async function readStatement(firestore: Firestore, id: string): Promise<Statement | undefined> {
	const snap = await firestore.collection(Collections.statements).doc(id).get();

	return snap.exists ? (snap.data() as Statement) : undefined;
}

/** The proposal as it is now, with its lesson; `undefined` when no estimate is wanted any more. */
async function loadLesson(
	firestore: Firestore,
	request: ImpactEstimate,
): Promise<Lesson | undefined> {
	const [proposal, main] = await Promise.all([
		readStatement(firestore, request.proposalId),
		readStatement(firestore, request.mainId),
	]);
	if (!proposal || proposal.hide === true || !main) return undefined;
	if (!impactEstimateSettingsOf(main).enabled) return undefined;
	const challenge = await readStatement(firestore, proposal.parentId);

	return { proposal, main, question: challenge?.statement ?? main.statement };
}

function answerOf(
	request: ImpactEstimate,
	textKey: string,
	outcome: PipelineOutcome,
	now: number,
): ImpactEstimate {
	const base: ImpactEstimate = {
		proposalId: request.proposalId,
		mainId: request.mainId,
		authorId: request.authorId,
		status: outcome.estimate ? 'ready' : 'failed',
		textKey,
		createdAt: request.createdAt,
		lastUpdate: now,
	};

	return outcome.estimate ? { ...base, ...outcome.estimate } : base;
}

/**
 * Replace the request with `answer` (or delete it when `answer` is null), unless the
 * document no longer holds this request.
 */
async function settleRequest(
	firestore: Firestore,
	request: ImpactEstimate,
	answer: ImpactEstimate | null,
): Promise<boolean> {
	const ref = estimateRef(firestore, request.proposalId);

	return firestore.runTransaction(async (tx) => {
		const fresh = await tx.get(ref);
		const current = fresh.exists ? (fresh.data() as ImpactEstimate) : undefined;
		if (!isSameRequest(current, request)) return false;
		if (answer) tx.set(ref, { ...answer });
		else tx.delete(ref);

		return true;
	});
}

async function estimateLesson(
	firestore: Firestore,
	request: ImpactEstimate,
	lesson: Lesson,
	deps: PipelineDeps,
): Promise<WorkerResult> {
	// The proposal's text NOW: an edit may have landed before its own request did.
	const text = lesson.proposal.statement;
	const packId = impactEstimateSettingsOf(lesson.main).packId;
	const outcome = await runEstimatePipeline(
		{ question: lesson.question, text, packId: packId !== null && getPack(packId) ? packId : null },
		deps,
	);
	const now = (deps.now ?? Date.now)();
	if (outcome.reachedHypothesis) {
		await writeModelGap(firestore, {
			text,
			mainId: request.mainId,
			lessonTitle: lesson.main.statement ?? '',
			reached: outcome.reachedHypothesis,
			now,
		});
	}
	const answer = answerOf(request, impactTextKey(text), outcome, now);
	if (!(await settleRequest(firestore, request, answer))) return 'superseded';
	if (!outcome.estimate) {
		// Ids and the failure's kind only: never the proposal's words.
		logError(new Error(`Impact estimate failed: ${outcome.failure ?? 'unknown'}`), {
			operation: OPERATION,
			statementId: request.proposalId,
			metadata: { mainId: request.mainId, failure: outcome.failure },
		});
	}

	return answer.status === 'ready' ? 'ready' : 'failed';
}

export async function answerEstimateRequest(
	firestore: Firestore,
	event: EstimateRequestEvent,
	deps: PipelineDeps,
): Promise<WorkerResult> {
	const { request } = event;
	if (request?.status !== 'pending') return 'ignored';
	try {
		await keepPreviousEstimate(firestore, event.proposalId, event.previous);
		const current = await estimateRef(firestore, event.proposalId).get();
		if (!isSameRequest(current.exists ? (current.data() as ImpactEstimate) : undefined, request)) {
			return 'stale';
		}
		const lesson = await loadLesson(firestore, request);
		if (!lesson) return (await settleRequest(firestore, request, null)) ? 'dropped' : 'superseded';

		return await estimateLesson(firestore, request, lesson, deps);
	} catch (error) {
		logError(error, {
			operation: OPERATION,
			statementId: event.proposalId,
			metadata: { mainId: request.mainId },
		});
		const failed = answerOf(
			request,
			request.textKey,
			{ estimate: null, reachedHypothesis: null },
			(deps.now ?? Date.now)(),
		);

		return (await settleRequest(firestore, request, failed).catch(() => false))
			? 'failed'
			: 'superseded';
	}
}
