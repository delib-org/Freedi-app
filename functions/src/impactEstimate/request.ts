import type { Firestore } from 'firebase-admin/firestore';
import {
	IMPACT_ESTIMATES_COLLECTION,
	impactEstimateSettingsOf,
	impactTextKey,
} from '@freedi/shared-types';
import type { ImpactEstimate, Statement } from '@freedi/shared-types';
import { logError } from '../utils/errorHandling';

/**
 * Asking for an impact estimate: `impactEstimates/{proposalId}` with status
 * `pending`. The worker (fn_onImpactEstimateWritten) starts on that write.
 *
 * Called by the proposal callables AFTER the proposal is written. It never
 * throws and never changes their answer: the student's send has already
 * succeeded, and an estimate is only a comment on it.
 */

export interface EstimateRequestInput {
	/** The lesson; the feature's switch is read from it. */
	main: Statement;
	mainId: string;
	proposalId: string;
	/** The proposal's `creatorId`, also when a teacher entered it for a student without a device. */
	authorId: string;
	/** The text just written: only its key is stored, and it is never logged. */
	text: string;
	now: number;
}

export function buildEstimateRequest(input: EstimateRequestInput): ImpactEstimate {
	return {
		proposalId: input.proposalId,
		mainId: input.mainId,
		authorId: input.authorId,
		status: 'pending',
		textKey: impactTextKey(input.text),
		createdAt: input.now,
		lastUpdate: input.now,
	};
}

export async function requestImpactEstimate(
	firestore: Firestore,
	input: EstimateRequestInput,
): Promise<void> {
	if (!impactEstimateSettingsOf(input.main).enabled) return;
	try {
		const request = buildEstimateRequest(input);
		const ref = firestore.collection(IMPACT_ESTIMATES_COLLECTION).doc(input.proposalId);
		const existing = await ref.get();
		// The same text was already asked about (a retry, or an edit that changed nothing).
		if (existing.exists && (existing.data() as ImpactEstimate).textKey === request.textKey) return;
		await ref.set(request);
	} catch (error) {
		logError(error, {
			operation: 'impactEstimate.requestImpactEstimate',
			statementId: input.proposalId,
			metadata: { mainId: input.mainId },
		});
	}
}
