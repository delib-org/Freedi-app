import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import {
	Collections,
	StudioActivityExportRequestSchema,
	type Statement,
	type StudioActivityExportResponse,
	type StudioProcessActivityRef,
} from '@freedi/shared-types';
import { db } from '../../db';
import { buildFullExport } from '../../utils/fullExportBuilder';
import { loadProcessAnchor } from './processAccess';
import { PROCESS_CALLABLE_OPTIONS, runProcessCall } from './processCall';
import { readReconciled } from './processStore';

const EXPORT_TIMEOUT_SECONDS = 300;

/** The statement ids of an activity's questions, in order; none for an activity without answers. */
function questionIdsOf(ref: StudioProcessActivityRef): string[] {
	if (ref.kind === 'survey') return ref.questionIds.length ? ref.questionIds : [ref.statementId];
	if (ref.kind === 'statement') return [ref.statementId];

	return [];
}

/**
 * Studio's export of one question of an activity: the same file the Main app's
 * admin export gives (same builder as `fullExport`), but authorized by the
 * organization role (owner or admin; system admins pass) instead of a
 * subscription on the statement. Both ids are checked against the process, so
 * a caller cannot export a statement that is not one of its activities'.
 */
export const fn_studioActivityExport = onCall(
	{ ...PROCESS_CALLABLE_OPTIONS, memory: '1GiB', timeoutSeconds: EXPORT_TIMEOUT_SECONDS },
	async (request: CallableRequest<unknown>): Promise<StudioActivityExportResponse> =>
		runProcessCall(
			'studioProcess.activityExport',
			request,
			StudioActivityExportRequestSchema,
			async (data) => {
				const { organizationId, processId, activityId, questionId } = data;
				const anchor = await loadProcessAnchor(organizationId, processId);
				const stored = await readReconciled(anchor);

				if (!stored.activityIds.includes(activityId)) {
					throw new HttpsError('not-found', 'That activity is not in this process');
				}
				const ref = stored.stages
					.flatMap((stage) => stage.activities)
					.find((candidate) => candidate.activityId === activityId);
				if (!ref || !questionIdsOf(ref).includes(questionId)) {
					throw new HttpsError('not-found', 'That question is not part of this activity');
				}

				const snap = await db.collection(Collections.statements).doc(questionId).get();
				if (!snap.exists) throw new HttpsError('not-found', 'Question not found');

				return buildFullExport(db, snap.data() as Statement);
			},
		),
);
