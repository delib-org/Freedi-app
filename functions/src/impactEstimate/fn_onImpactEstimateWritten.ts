import type { Change, DocumentSnapshot, FirestoreEvent } from 'firebase-functions/v2/firestore';
import type { ImpactEstimate } from '@freedi/shared-types';
import { db } from '../db';
import { checkLanguage } from '../fn_profanityChecker';
import { askOpenAiModel } from './openAiModel';
import { answerEstimateRequest } from './worker';

/**
 * Firestore trigger on `impactEstimates/{proposalId}` (registered in index.ts
 * as `onImpactEstimateWritten`). Every write lands here; only a `pending`
 * document is a request, so the worker's own answers end at once.
 */

type EstimateWrittenEvent = FirestoreEvent<
	Change<DocumentSnapshot> | undefined,
	{ proposalId: string }
>;

function estimateOf(snapshot: DocumentSnapshot | undefined): ImpactEstimate | undefined {
	return snapshot?.exists ? (snapshot.data() as ImpactEstimate) : undefined;
}

export async function onImpactEstimateWritten(event: EstimateWrittenEvent): Promise<void> {
	await answerEstimateRequest(
		db,
		{
			proposalId: event.params.proposalId,
			request: estimateOf(event.data?.after),
			previous: estimateOf(event.data?.before),
		},
		{ ask: askOpenAiModel, detect: checkLanguage },
	);
}
