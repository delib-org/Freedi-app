import type { ImpactEstimate } from '@freedi/shared-types';
import type { EstimateSource } from './impactEstimateStore';

/**
 * The estimates a rating list shows, taken when the LIST is drawn or refreshed
 * and never while a card is on screen (IA 5): a line arriving under a finger
 * would move the five faces.
 *
 *   'all'  the whole list is read again whenever its items change (RatedList
 *          re-sorts at that same moment).
 *   'new'  only items that were not listed before are read (All proposals: a
 *          served card keeps what it had when its batch arrived).
 *
 * The teacher may let the class see the estimates while a list is on screen:
 * those cards were drawn without a line and stay so until the list changes.
 */
export type SnapshotMode = 'all' | 'new';

const OFF_KEY = 'off';

export class EstimateSnapshot {
	private key = OFF_KEY;
	private taken = new Map<string, ImpactEstimate>();
	/** Items already read while the source was loaded (mode 'new'). */
	private seen = new Set<string>();
	/** The list as it was drawn while the class did not see estimates; null once it changed. */
	private drawnOff: string | null = null;

	/** Called on every draw with the list's ids, in order. Reads the source only when the list changed. */
	sync(source: EstimateSource | null, ids: readonly string[], mode: SnapshotMode = 'all'): void {
		const listed = ids.join(',');
		if (!source) {
			this.key = OFF_KEY;
			this.taken.clear();
			this.seen.clear();
			this.drawnOff = listed;

			return;
		}
		// The switch was turned on over these very cards: no line slides into them.
		if (this.drawnOff === listed) {
			if (mode === 'new') for (const id of ids) this.seen.add(id);

			return;
		}
		this.drawnOff = null;
		const key = `${source.loaded ? 1 : 0}:${listed}`;
		if (key === this.key) return;
		this.key = key;
		if (!source.loaded) return;
		if (mode === 'all') {
			this.taken.clear();
			this.seen.clear();
		}
		for (const id of ids) {
			if (this.seen.has(id)) continue;
			this.seen.add(id);
			const estimate = source.of(id);
			if (estimate?.status === 'ready') this.taken.set(id, estimate);
		}
	}

	of(proposalId: string): ImpactEstimate | null {
		return this.taken.get(proposalId) ?? null;
	}
}
