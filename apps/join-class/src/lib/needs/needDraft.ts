import type { ClassNeedsResponse } from '@freedi/shared-types';
import { captureException } from '../sentry';
import { classNeedsStudent } from './api';
import { createPhoneDraft } from './phoneDraft';
import { isBlocked } from './textSender';

/** The need a student did not send yet: it is sent by itself when the time for writing ends. */

const draft = createPhoneDraft('joinClass.needDraft');

export const readDraft = draft.read;
export const keepDraft = draft.keep;

/** Sends the text. What the server took, or refused for its words, is no draft any more. */
export async function sendNeed(
	mainId: string,
	text: string,
	advised = 0,
): Promise<ClassNeedsResponse> {
	const answer = await classNeedsStudent({ action: 'sendNeed', mainId, text, advised });
	if (answer.ok || isBlocked(answer)) draft.drop(mainId, text);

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
