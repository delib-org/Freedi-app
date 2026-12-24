import type { ClassNeedsResponse } from '@freedi/shared-types';
import { captureException } from '../sentry';
import { getUserState } from '../user';
import { classNeedsStudent } from './api';

/**
 * What the student typed and did not send yet. It is kept on this phone, so a reload loses
 * nothing, and it is sent by itself when the time for writing ends.
 */

const KEY = 'joinClass.needDraft';

/** A phone may pass from hand to hand: a draft belongs to one student in one game. */
const ownerOf = (mainId: string): string => `${mainId}--${getUserState().user?.uid ?? ''}`;

export function readDraft(mainId: string): string | null {
	try {
		const raw = localStorage.getItem(KEY);
		const draft = raw ? (JSON.parse(raw) as { owner?: string; text?: string }) : null;

		if (draft?.owner === ownerOf(mainId)) return draft.text || null;
		// Someone else's words do not stay on a phone that changed hands.
		if (raw && getUserState().user) localStorage.removeItem(KEY);

		return null;
	} catch {
		// Storage blocked or a broken entry: there is no draft.
		return null;
	}
}

export function keepDraft(mainId: string, text: string): void {
	try {
		localStorage.setItem(KEY, JSON.stringify({ owner: ownerOf(mainId), text }));
	} catch {
		// Storage blocked: the text lives on the screen only.
	}
}

function dropDraft(mainId: string, text: string): void {
	if (readDraft(mainId) !== text) return;
	try {
		localStorage.removeItem(KEY);
	} catch {
		// Storage blocked: there was nothing to remove.
	}
}

/** Sends the text. What the server took, or refused for its words, is no draft any more. */
export async function sendNeed(mainId: string, text: string): Promise<ClassNeedsResponse> {
	const answer = await classNeedsStudent({ action: 'sendNeed', mainId, text });
	if (answer.ok || answer.reason === 'language') dropDraft(mainId, text);

	return answer;
}

/** The time ended: what is left on the phone goes to the class. Nobody waits for the answer. */
export async function sendLeftDraft(mainId: string): Promise<void> {
	const text = readDraft(mainId);
	if (!text?.trim()) return;
	try {
		await sendNeed(mainId, text);
	} catch (error) {
		captureException(error, { operation: 'needs.sendLeftDraft', mainId });
	}
}
