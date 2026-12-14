import { Timestamp } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import {
	IMPACT_MODEL_GAPS_COLLECTION,
	IMPACT_MODEL_GAP_DAYS,
	getRandomUID,
} from '@freedi/shared-types';
import type { ImpactModelGap } from '@freedi/shared-types';
import { logError } from '../utils/errorHandling';
import type { ReachedHypothesis } from './types';

/**
 * The missing-mechanisms log: one document per proposal no mechanism card
 * could compute, so the model's authors see what to add next. It holds the
 * proposal's words and the lesson, and nothing that says who wrote them: no
 * uid, no name, not even the proposal's id.
 *
 * Kept IMPACT_MODEL_GAP_DAYS. `expiresAt` is milliseconds, like every timestamp
 * here; `expireAt` beside it is the same moment as a native Timestamp, because a
 * Firestore TTL policy only honours Timestamp fields (the repo's exception, as in
 * joinRegistrationBackups). One-time setup per project:
 *   gcloud firestore fields ttls update expireAt \
 *     --collection-group=impactModelGaps --enable-ttl --project=<project>
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface GapInput {
	text: string;
	mainId: string;
	lessonTitle: string;
	reached: ReachedHypothesis;
	now: number;
}

export function buildModelGap(input: GapInput): ImpactModelGap {
	return {
		text: input.text,
		mainId: input.mainId,
		lessonTitle: input.lessonTitle,
		packId: input.reached.packId,
		cardId: input.reached.cardId,
		createdAt: input.now,
		expiresAt: input.now + IMPACT_MODEL_GAP_DAYS * MS_PER_DAY,
	};
}

/** Never throws: a lost log line must not cost the student their estimate. */
export async function writeModelGap(firestore: Firestore, input: GapInput): Promise<void> {
	try {
		const gap = buildModelGap(input);
		await firestore
			.collection(IMPACT_MODEL_GAPS_COLLECTION)
			.doc(getRandomUID())
			.set({ ...gap, expireAt: Timestamp.fromMillis(gap.expiresAt) });
	} catch (error) {
		logError(error, {
			operation: 'impactEstimate.writeModelGap',
			metadata: { mainId: input.mainId, cardId: input.reached.cardId },
		});
	}
}
