import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

/**
 * Proof that an option got its live-synth look.
 *
 * A trigger killed from outside (out of memory, cold-start crash) runs no
 * `catch`, writes no audit row and queues no retry, so nothing in the database
 * could tell "checked, nothing to merge" from "never checked". One small doc per
 * finished option makes the difference visible; `fn_synthesisRecover` re-queues
 * the options that lack one.
 *
 * Kept off the statement itself: a write there would fire every
 * statement-update trigger.
 */
export const PROCESSED_COLLECTION = '_liveSynthProcessed';

export type ProcessedOutcome = 'finished' | 'recovered';

/** Outcomes that leave the option without a real look, or need no marker. */
const UNMARKED_REASONS: ReadonlySet<string> = new Set([
	// Transient: let the recovery sweep try again.
	'no-embedding',
	// Synthesis is off here; the sweep ignores these questions too.
	'continuous-synthesis-disabled',
]);

export function shouldMarkProcessed(reason: string): boolean {
	return !UNMARKED_REASONS.has(reason);
}

/** Never throws: a missing marker only costs one redundant, idempotent re-run. */
export async function markProcessed(optionId: string, outcome: ProcessedOutcome): Promise<void> {
	try {
		await getFirestore()
			.collection(PROCESSED_COLLECTION)
			.doc(optionId)
			.set({ optionId, outcome, processedAt: Date.now() });
	} catch (error) {
		logger.warn('liveSynth.processedMarker: write failed (non-fatal)', {
			optionId,
			error: error instanceof Error ? error.message : String(error),
		});
	}
}

/** Which of these options have no marker. */
export async function findUnprocessed(optionIds: string[]): Promise<string[]> {
	if (optionIds.length === 0) return [];
	const markers = getFirestore().collection(PROCESSED_COLLECTION);
	const snaps = await getFirestore().getAll(...optionIds.map((id) => markers.doc(id)));

	return snaps.filter((snap) => !snap.exists).map((snap) => snap.id);
}
