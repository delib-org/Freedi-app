/**
 * Firestore reads of the privacy-preserving export (Admin SDK).
 *
 * The raw per-user data read here never leaves the server; `builder.ts`
 * aggregates and anonymizes it.
 */

import { getFirestore, type Query, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { Collections, Statement, Evaluation, UserDemographicQuestion } from '@freedi/shared-types';
import type { CounterProgress } from '@freedi/shared-types';
import { fetchEvaluationsForIds } from '../condensation/aggregation';
import { PRIVACY_CONFIG } from './kAnonymity';
import { mergedSourceIds } from './optionStats';
import type { CastVote } from './timeline';

/** Demographic answer document structure from Firestore (`usersData`). */
export interface DemographicAnswer {
	userQuestionId: string;
	userId: string;
	answer?: string;
	answerOptions?: string[];
	statementId: string;
	topParentId?: string;
	scope?: 'group' | 'statement';
}

/** Load the parent statement; throws when it does not exist. */
export async function loadParentStatement(statementId: string): Promise<Statement> {
	const db = getFirestore();
	const snap = await db.collection(Collections.statements).doc(statementId).get();
	if (!snap.exists) {
		throw new Error(`Parent statement not found: ${statementId}`);
	}

	return snap.data() as Statement;
}

/** The question's top statement (N may be declared there); null when it is the question itself or missing. */
export async function loadTopStatement(question: Statement): Promise<Statement | null> {
	const topId = question.topParentId;
	if (!topId || topId === question.statementId) return null;
	const snap = await getFirestore().collection(Collections.statements).doc(topId).get();

	return snap.exists ? (snap.data() as Statement) : null;
}

/**
 * Evaluations on merged-stats sources outside this question (a cluster can
 * absorb one from elsewhere). Votes under the question are already loaded.
 */
export async function fetchOutsideSourceEvaluations(
	options: Statement[],
	loadedStatementIds: Set<string>,
): Promise<Evaluation[]> {
	const missing = [...mergedSourceIds(options)].filter((id) => !loadedStatementIds.has(id));

	return missing.length > 0 ? fetchEvaluationsForIds(missing) : [];
}

/** Documents whose `field` is one of `values`, read in batches Firestore allows. */
async function readInBatches<T>(
	values: string[],
	queryFor: (batch: string[]) => Query,
	read: (doc: QueryDocumentSnapshot) => T,
): Promise<T[]> {
	const BATCH_SIZE = PRIVACY_CONFIG.IN_QUERY_BATCH_SIZE;
	const results: T[] = [];
	for (let i = 0; i < values.length; i += BATCH_SIZE) {
		const snapshot = await queryFor(values.slice(i, i + BATCH_SIZE)).get();
		snapshot.docs.forEach((doc) => results.push(read(doc)));
	}

	return results;
}

export interface LoadedEvaluations {
	evaluations: Evaluation[];
	votes: CastVote[];
}

/**
 * Every evaluation cast directly under any of the questions. An evaluation
 * stores only its last change (`updatedAt`), so the time it was first cast is
 * the document's own creation time.
 */
export async function fetchEvaluations(questionIds: string[]): Promise<LoadedEvaluations> {
	const rows = await readInBatches(
		questionIds,
		(batch) => getFirestore().collection(Collections.evaluations).where('parentId', 'in', batch),
		(doc) => {
			const evaluation = doc.data() as Evaluation;

			return { evaluation, castAt: doc.createTime?.toMillis() ?? evaluation.updatedAt };
		},
	);

	return {
		evaluations: rows.map((row) => row.evaluation),
		votes: rows.map(({ evaluation, castAt }) => ({
			evaluatorId: evaluation.evaluatorId,
			statementId: evaluation.statementId,
			castAt,
		})),
	};
}

/** The open/evaluate counters of each question, by question id. */
export async function fetchProgress(
	questionIds: string[],
): Promise<Map<string, CounterProgress | undefined>> {
	const progress = getFirestore().collection(Collections.questionProgress);
	const entries = await Promise.all(
		questionIds.map(
			async (id) => [id, (await progress.doc(id).get()).data() as CounterProgress] as const,
		),
	);

	return new Map(entries);
}

/** Demographic questions of the exported questions, including the group-level ones. */
export async function fetchDemographicQuestions(
	questionIds: string[],
	topParentId: string | undefined,
): Promise<UserDemographicQuestion[]> {
	const questionsRef = getFirestore().collection(Collections.userDemographicQuestions);

	const [ownQuestions, groupSnapshot] = await Promise.all([
		readInBatches(
			questionIds,
			(batch) => questionsRef.where('statementId', 'in', batch),
			(doc) => doc.data() as UserDemographicQuestion,
		),
		topParentId
			? questionsRef.where('topParentId', '==', topParentId).where('scope', '==', 'group').get()
			: null,
	]);

	const groupQuestions = groupSnapshot
		? groupSnapshot.docs.map((doc) => doc.data() as UserDemographicQuestion)
		: [];

	return [...groupQuestions, ...ownQuestions.filter((q) => q.scope !== 'group')];
}

/** Every user's answers to the given demographic questions. */
export async function fetchAllDemographicAnswers(
	demographicQuestionIds: string[],
): Promise<DemographicAnswer[]> {
	return readInBatches(
		demographicQuestionIds,
		(batch) =>
			getFirestore().collection(Collections.usersData).where('userQuestionId', 'in', batch),
		(doc) => doc.data() as DemographicAnswer,
	);
}
