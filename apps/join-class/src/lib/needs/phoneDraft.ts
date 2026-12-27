import { getUserState } from '../user';

/** Words a student typed and did not send yet, kept on this phone so a reload loses nothing. */

export interface PhoneDraft {
	read: (mainId: string) => string | null;
	keep: (mainId: string, text: string) => void;
	/** Forgets the draft, unless other words were typed meanwhile. */
	drop: (mainId: string, text: string) => void;
}

/** A phone may pass from hand to hand: a draft belongs to one student in one game. */
const ownerOf = (mainId: string): string => `${mainId}--${getUserState().user?.uid ?? ''}`;

export function createPhoneDraft(key: string): PhoneDraft {
	const read = (mainId: string): string | null => {
		try {
			const raw = localStorage.getItem(key);
			const draft = raw ? (JSON.parse(raw) as { owner?: string; text?: string }) : null;

			if (draft?.owner === ownerOf(mainId)) return draft.text || null;
			// Someone else's words do not stay on a phone that changed hands.
			if (raw && getUserState().user) localStorage.removeItem(key);

			return null;
		} catch {
			// Storage blocked or a broken entry: there is no draft.
			return null;
		}
	};

	return {
		read,
		keep(mainId, text) {
			try {
				localStorage.setItem(key, JSON.stringify({ owner: ownerOf(mainId), text }));
			} catch {
				// Storage blocked: the text lives on the screen only.
			}
		},
		drop(mainId, text) {
			if (read(mainId) !== text) return;
			try {
				localStorage.removeItem(key);
			} catch {
				// Storage blocked: there was nothing to remove.
			}
		},
	};
}
