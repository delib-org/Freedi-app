import { onCall, HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v1';
import type { Firestore } from 'firebase-admin/firestore';
import { safeParse } from 'valibot';
import {
	Collections,
	JoinDeleteStatementTreeRequest,
	JoinDeleteStatementTreeRequestSchema,
	JoinDeleteStatementTreeResponse,
	Statement,
	functionConfig,
} from '@freedi/shared-types';
import { db } from '../../db';
import { ALLOWED_ORIGINS } from '../../config/cors';
import { logError } from '../../utils/errorHandling';
import { assertMayDeleteTree } from './treeDeleteAccess';
import {
	assertDeletableTarget,
	assertNotJoinMain,
	collectDescendantLevels,
	deleteStatements,
} from './statementTree';

const OPERATION = 'joinDelete.fn_joinDeleteStatementTree';

/**
 * Join's cascade delete: a sub-question or an answer (option) with everything
 * under it (paragraphs, chat, chat paragraphs), deepest first and the target
 * last, so a failure part-way leaves the target in place to retry.
 *
 * It replaced browser batches that firestore.rules could not judge: every
 * delete there reads a different subscription doc, and a batched write may
 * make only 20 such reads, so any real tree was denied.
 *
 * Order of checks: signed in → valid id → target read (gone = `{ deleted: 0 }`)
 * → authorization (see treeDeleteAccess.ts) → target kind → not a Join main
 * question → the tree (no question, nothing protected, bounded) → delete.
 * Nothing under the target is read until the caller is authorized.
 *
 * `evaluations` are NOT deleted: the `deleteEvaluation` trigger writes the
 * recomputed aggregate back onto the parent option and would resurrect it.
 */
export async function deleteStatementTree(
	firestore: Firestore,
	uid: string | undefined,
	data: unknown,
): Promise<JoinDeleteStatementTreeResponse> {
	if (!uid) {
		throw new HttpsError('unauthenticated', 'User must be signed in');
	}
	const parsed = safeParse(JoinDeleteStatementTreeRequestSchema, data);
	if (!parsed.success) {
		throw new HttpsError('invalid-argument', 'A valid statementId is required');
	}
	const { statementId }: JoinDeleteStatementTreeRequest = parsed.output;

	const snap = await firestore.collection(Collections.statements).doc(statementId).get();
	if (!snap.exists) return { deleted: 0 };
	const target = { ...(snap.data() as Statement), statementId };

	const via = await assertMayDeleteTree(firestore, uid, target);
	assertDeletableTarget(target);
	await assertNotJoinMain(firestore, uid, target);

	const levels = await collectDescendantLevels(firestore, statementId);
	const orderedIds = [...levels.slice().reverse().flat(), statementId];
	await deleteStatements(firestore, orderedIds);

	logger.info('[fn_joinDeleteStatementTree] deleted', {
		statementId,
		userId: uid,
		via,
		deleted: orderedIds.length,
	});

	return { deleted: orderedIds.length };
}

export const fn_joinDeleteStatementTree = onCall(
	{
		region: functionConfig.region,
		cors: [...ALLOWED_ORIGINS],
		timeoutSeconds: 300,
		memory: '512MiB',
	},
	async (
		request: CallableRequest<JoinDeleteStatementTreeRequest>,
	): Promise<JoinDeleteStatementTreeResponse> => {
		const uid = request.auth?.uid;
		try {
			return await deleteStatementTree(db, uid, request.data);
		} catch (error) {
			if (error instanceof HttpsError) {
				if (error.code === 'permission-denied' || error.code === 'failed-precondition') {
					logger.warn('[fn_joinDeleteStatementTree] refused', {
						code: error.code,
						userId: uid,
						statementId: request.data?.statementId,
						details: error.details,
					});
				}
				throw error;
			}
			logError(error, {
				operation: OPERATION,
				userId: uid,
				statementId:
					typeof request.data?.statementId === 'string' ? request.data.statementId : undefined,
			});
			throw new HttpsError('internal', 'Could not delete the statement');
		}
	},
);
