import { Statement, StatementType } from '@freedi/shared-types';
import type { AddStatementCommit, AddStatementIntent } from '@/redux/statements/newStatementSlice';
import type { PhrasingHelpResult } from '@/services/suggestionImprovement';
import { isPhrasingHelpEnabled } from '@/helpers/phrasingHelpSetting';
import { PHRASING_HELP, VALIDATION } from '@/constants/common';
import type { FlowDraft } from './createStatementFlow';

/**
 * Phrasing help ("Make it clear and neutral") as a pure state machine
 * (IA spec docs/ia/main-group-size-and-phrasing-help.md, part B).
 * The hook (usePhrasingHelp) makes the request; this file decides what the
 * participant sees next. Nothing here publishes or changes the draft.
 */
export type PhrasingStatus = 'idle' | 'loading' | 'proposal' | 'same' | 'error' | 'unavailable';

export interface PhrasingState {
	status: PhrasingStatus;
	/** The participant's text the request was made for. */
	original: FlowDraft | null;
	proposal: FlowDraft | null;
	failuresInARow: number;
}

export type PhrasingEvent =
	| { type: 'ASK'; draft: FlowDraft }
	| { type: 'RESULT'; result: PhrasingHelpResult }
	| { type: 'CANCEL' }
	| { type: 'CLOSE_PROPOSAL' }
	| { type: 'DRAFT_EDITED' };

export const initialPhrasingState: PhrasingState = {
	status: 'idle',
	original: null,
	proposal: null,
	failuresInARow: 0,
};

interface PhrasingOffer {
	parent: Statement | 'top';
	intent: AddStatementIntent;
	commit: AddStatementCommit;
	/** The structured-debate refinery already rewrites the idea. */
	hasPreCheck: boolean;
}

/** B1: an answer to a question, going to the database, no refinery, and the host has not turned it off. */
export function isPhrasingHelpOffered({
	parent,
	intent,
	commit,
	hasPreCheck,
}: PhrasingOffer): boolean {
	if (parent === 'top' || parent.statementType !== StatementType.question) return false;
	if (intent !== 'answer' || commit !== 'db' || hasPreCheck) return false;

	return isPhrasingHelpEnabled(parent.statementSettings);
}

/** Same minimum as the "Add" button. */
export function isLongEnoughToPhrase(draft: FlowDraft): boolean {
	return draft.title.trim().length >= VALIDATION.MIN_TITLE_LENGTH;
}

function comparable(draft: FlowDraft): string {
	return `${draft.title}\n${draft.description}`
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/[\s.,;:!?…。،؛؟]+$/u, '');
}

/** Equal after trimming and ignoring case, spacing and end punctuation. */
export function isSameWording(a: FlowDraft, b: FlowDraft): boolean {
	return comparable(a) === comparable(b);
}

function onResult(state: PhrasingState, result: PhrasingHelpResult): PhrasingState {
	if (result.status === 'unavailable') return { ...state, status: 'unavailable', proposal: null };
	if (result.status === 'error') {
		const failuresInARow = state.failuresInARow + 1;
		const isGivingUp = failuresInARow >= PHRASING_HELP.MAX_FAILURES_IN_A_ROW;

		return {
			...state,
			status: isGivingUp ? 'unavailable' : 'error',
			proposal: null,
			failuresInARow,
		};
	}
	const proposal: FlowDraft = { title: result.title, description: result.description };
	const isSame = !state.original || isSameWording(state.original, proposal);

	return {
		...state,
		status: isSame ? 'same' : 'proposal',
		proposal: isSame ? null : proposal,
		failuresInARow: 0,
	};
}

export function phrasingReducer(state: PhrasingState, event: PhrasingEvent): PhrasingState {
	switch (event.type) {
		case 'ASK': {
			const canAsk = state.status === 'idle' || state.status === 'same' || state.status === 'error';
			if (!canAsk || !isLongEnoughToPhrase(event.draft)) return state;

			return { ...state, status: 'loading', original: event.draft, proposal: null };
		}
		case 'RESULT':
			return state.status === 'loading' ? onResult(state, event.result) : state;
		case 'CANCEL':
			return state.status === 'loading' ? { ...state, status: 'idle', original: null } : state;
		case 'CLOSE_PROPOSAL':
			if (state.status !== 'proposal') return state;

			return { ...state, status: 'idle', original: null, proposal: null };
		case 'DRAFT_EDITED':
			// "Already clear and neutral" was about the text as it was.
			return state.status === 'same' ? { ...state, status: 'idle', original: null } : state;
		default:
			return state;
	}
}
