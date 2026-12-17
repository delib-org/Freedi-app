import { onCall, HttpsError } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { FullExportRequest, FullExportResponse, functionConfig } from '@freedi/shared-types';
import { db } from './index';
import { assertStatementAdmin } from './progress/assertStatementAdmin';
import { logError } from './utils/errorHandling';
import { buildFullExport } from './utils/fullExportBuilder';

export async function applyFullExport(
	firestore: Firestore,
	uid: string | undefined,
	data: Partial<FullExportRequest> | undefined,
): Promise<FullExportResponse> {
	if (!uid) {
		throw new HttpsError('unauthenticated', 'User must be authenticated');
	}

	const statementId = data?.statementId;

	if (!statementId || typeof statementId !== 'string') {
		throw new HttpsError('invalid-argument', 'statementId is required');
	}

	try {
		const { statement: main } = await assertStatementAdmin(
			uid,
			statementId,
			'fullExport.applyFullExport',
		);

		return await buildFullExport(firestore, main);
	} catch (error) {
		if (error instanceof HttpsError) throw error;

		logError(error, { operation: 'fullExport.applyFullExport', userId: uid, statementId });
		throw new HttpsError('internal', 'Export failed');
	}
}

/**
 * Admin export of a question: every child read server-side with the Admin SDK,
 * so the file never depends on what the admin's browser happened to load.
 */
export const fullExport = onCall<FullExportRequest>(
	{
		region: functionConfig.region,
		timeoutSeconds: 300,
		memory: '1GiB',
	},
	async (request): Promise<FullExportResponse> =>
		applyFullExport(db, request.auth?.uid, request.data),
);
