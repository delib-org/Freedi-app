/**
 * Local drafts of the table write boxes (lane C3). A send that fails, or a
 * phone that reloads, must not lose what a student wrote (IA §9b): the text is
 * kept under Join's `freedi_joinclass_` prefix until it is sent.
 *
 * The key carries the uid of whoever wrote the draft: a phone that is passed on
 * (a shared class device) never shows the previous student's words to the next one.
 */

export const DRAFT_KEY_PREFIX = 'freedi_joinclass_c3_';

export type DraftKind = 'answer' | 'proposal';

export function draftKey(uid: string, scopeId: string, kind: DraftKind): string {
	return `${DRAFT_KEY_PREFIX}${uid}_${scopeId}_${kind}`;
}

export function readDraft(uid: string, scopeId: string, kind: DraftKind): string {
	if (!uid) return '';
	try {
		return localStorage.getItem(draftKey(uid, scopeId, kind)) ?? '';
	} catch (error) {
		console.error('[C3] readDraft failed:', error);

		return '';
	}
}

export function writeDraft(uid: string, scopeId: string, kind: DraftKind, text: string): void {
	if (!uid) return;
	try {
		if (text) localStorage.setItem(draftKey(uid, scopeId, kind), text);
		else localStorage.removeItem(draftKey(uid, scopeId, kind));
	} catch (error) {
		console.error('[C3] writeDraft failed:', error);
	}
}

export function clearDraft(uid: string, scopeId: string, kind: DraftKind): void {
	writeDraft(uid, scopeId, kind, '');
}

/**
 * Removes every draft that was not written by this uid, including the older keys that carried
 * no uid at all: a shared phone must not keep the last student's words around.
 */
export function clearForeignDrafts(uid: string): void {
	if (!uid) return;
	try {
		const own = `${DRAFT_KEY_PREFIX}${uid}_`;
		const stale: string[] = [];
		for (let i = 0; i < localStorage.length; i++) {
			const key = localStorage.key(i);
			if (key && key.startsWith(DRAFT_KEY_PREFIX) && !key.startsWith(own)) stale.push(key);
		}
		for (const key of stale) localStorage.removeItem(key);
	} catch (error) {
		console.error('[C3] clearForeignDrafts failed:', error);
	}
}
