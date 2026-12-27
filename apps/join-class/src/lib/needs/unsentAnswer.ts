import { createPhoneDraft } from './phoneDraft';

/**
 * A tapped answer (a side, the picks, the placements) that the server has not taken yet, kept
 * on this phone: on a weak network a reload, or a tab the browser drops, would lose it. It is
 * sent again when the screen opens, and forgotten once the server has it.
 */

export interface UnsentAnswer<T> {
	/** `version` is the list the answer was given on: an answer to another list is not read. */
	read: (mainId: string, version: number) => T | null;
	keep: (mainId: string, version: number, value: T) => void;
	/** The server took it; a newer answer given meanwhile stays. */
	drop: (mainId: string, version: number, value: T) => void;
}

export function createUnsentAnswer<T>(key: string): UnsentAnswer<T> {
	const draft = createPhoneDraft(key);
	const pack = (version: number, value: T): string => JSON.stringify({ version, value });

	return {
		read(mainId, version) {
			const raw = draft.read(mainId);
			if (!raw) return null;
			try {
				const kept = JSON.parse(raw) as { version?: number; value?: T };

				return kept.version === version ? (kept.value ?? null) : null;
			} catch {
				return null;
			}
		},
		keep: (mainId, version, value) => draft.keep(mainId, pack(version, value)),
		drop: (mainId, version, value) => draft.drop(mainId, pack(version, value)),
	};
}
