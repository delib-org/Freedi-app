import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassNeedsResponse } from '@freedi/shared-types';
import { classNeedsStudent } from './api';
import { createPhoneDraft } from './phoneDraft';

/** A student chooses a question for the group. The first choice the server takes is the group's. */

export interface ChoiceKey {
	mainId: string;
	tableId: string;
	/** From 0. A late tap of one round is never taken for the next. */
	round: number;
}

const draft = createPhoneDraft('joinClass.questionDraft');

/** An own question that was not sent in one round is offered again in the next. */
export const readQuestionDraft = draft.read;
export const keepQuestionDraft = draft.keep;

export function chooseQuestion(at: ChoiceKey, key: string): Promise<ClassNeedsResponse> {
	return classNeedsStudent({ action: 'chooseQuestion', ...at, key });
}

export async function askOwnQuestion(at: ChoiceKey, text: string): Promise<ClassNeedsResponse> {
	const answer = await classNeedsStudent({ action: 'askOwnQuestion', ...at, text });
	if (answer.ok || answer.reason === NEEDS_REFUSAL.language) draft.drop(at.mainId, text);

	return answer;
}
