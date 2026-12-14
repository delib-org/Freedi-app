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
 */
export type SnapshotMode = 'all' | 'new';

const OFF_KEY = 'off';

export class EstimateSnapshot {
	private key = OFF_KEY;
	private taken = new Map<string, ImpactEstimate>();
	/** Items already read while the source was loaded (mode 'new'). */
	private seen = new Set<string>();

	/** Called on every draw with the list's ids, in order. Reads the source only when the list changed. */
	sync(source: EstimateSource | null, ids: readonly string[], mode: SnapshotMode = 'all'): void {
		if (!source) {
			this.key = OFF_KEY;
			this.taken.clear();
			this.seen.clear();

			return;
		}
		const key = `${source.loaded ? 1 : 0}:${ids.join(',')}`;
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
