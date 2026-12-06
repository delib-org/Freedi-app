/**
 * Phrasing help ("Make it clear and neutral") as a pure state machine, the Join
 * twin of the main app's `phrasingHelpState.ts` and MC's `phrasingState.ts`.
 * The controller (phrasingController.ts) makes the request; this file decides
 * what the writer sees next. Nothing here publishes or changes the text.
 */

/** Same minimum the main app asks of a title before offering the help. */
export const PHRASING_MIN_TITLE_LENGTH = 3;
/** The server refuses a longer title + description (PHRASING_MAX_INPUT_LENGTH). */
export const PHRASING_MAX_INPUT_LENGTH = 6000;
/** Failures in a row after which the help is shown as unavailable for this modal. */
export const PHRASING_MAX_FAILURES_IN_A_ROW = 2;

/** A suggestion as the server sees it: the first line, and the rest. */
export interface PhrasingDraft {
	title: string;
	description: string;
}

/**
 * 'error' may be tried again. 'unavailable' may not for now: offline, not
 * signed in, or the rate limit was reached.
 */
export type PhrasingHelpResult =
	| { status: 'ok'; title: string; description: string }
	| { status: 'error' }
	| { status: 'unavailable' };

export type PhrasingStatus = 'idle' | 'loading' | 'proposal' | 'same' | 'error' | 'unavailable';

export interface PhrasingState {
	status: PhrasingStatus;
	/** The writer's text the request was made for. */
	original: PhrasingDraft | null;
	proposal: PhrasingDraft | null;
	failuresInARow: number;
}

export type PhrasingEvent =
	| { type: 'ASK'; draft: PhrasingDraft }
	| { type: 'RESULT'; result: PhrasingHelpResult }
	| { type: 'CANCEL' }
	| { type: 'CLOSE_PROPOSAL' }
	| { type: 'TEXT_EDITED' };

export const initialPhrasingState: PhrasingState = {
	status: 'idle',
	original: null,
	proposal: null,
	failuresInARow: 0,
};

interface PhrasingHelpSettings {
	enableAIImprovement?: boolean | null;
}

/**
 * Phrasing help is ON unless the host turned it off: only an explicit `false`
 * on the question disables it. "Never set" means on.
 */
export function isPhrasingHelpEnabled(settings: PhrasingHelpSettings | null | undefined): boolean {
	return settings?.enableAIImprovement !== false;
}

/**
 * Join writes a suggestion in one textarea: the first non-empty line is the
 * title, every following non-empty line a paragraph (same reading as
 * `createSuggestion`).
 */
export function splitDraftText(text: string): PhrasingDraft {
	const lines = text
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.length > 0);

	return { title: lines[0] ?? '', description: lines.slice(1).join('\n') };
}

/** Enough text to phrase, and not more than the server accepts. */
export function isPhrasable(draft: PhrasingDraft): boolean {
	const length = draft.title.length + draft.description.length;

	return (
		draft.title.trim().length >= PHRASING_MIN_TITLE_LENGTH && length <= PHRASING_MAX_INPUT_LENGTH
	);
}

function comparable(draft: PhrasingDraft): string {
	return `${draft.title}\n${draft.description}`
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/[\s.,;:!?…。،؛؟]+$/u, '');
}

/** Equal after trimming and ignoring case, spacing and end punctuation. */
export function isSameWording(a: PhrasingDraft, b: PhrasingDraft): boolean {
	return comparable(a) === comparable(b);
}

function onResult(state: PhrasingState, result: PhrasingHelpResult): PhrasingState {
	if (result.status === 'unavailable') return { ...state, status: 'unavailable', proposal: null };
	if (result.status === 'error') {
		const failuresInARow = state.failuresInARow + 1;
		const isGivingUp = failuresInARow >= PHRASING_MAX_FAILURES_IN_A_ROW;

		return {
			...state,
			status: isGivingUp ? 'unavailable' : 'error',
			proposal: null,
			failuresInARow,
		};
	}
	const proposal: PhrasingDraft = { title: result.title, description: result.description };
	const isSame = !state.original || isSameWording(state.original, proposal);

	return {
		...state,
		status: isSame ? 'same' : 'proposal',
		proposal: isSame ? null : proposal,
		failuresInARow: 0,
	};
}

/** The entry point can be pressed from these states. */
export function canAskFrom(status: PhrasingStatus): boolean {
	return status === 'idle' || status === 'same' || status === 'error';
}

export function phrasingReducer(state: PhrasingState, event: PhrasingEvent): PhrasingState {
	switch (event.type) {
		case 'ASK':
			if (!canAskFrom(state.status) || !isPhrasable(event.draft)) return state;

			return { ...state, status: 'loading', original: event.draft, proposal: null };
		case 'RESULT':
			return state.status === 'loading' ? onResult(state, event.result) : state;
		case 'CANCEL':
			return state.status === 'loading' ? { ...state, status: 'idle', original: null } : state;
		case 'CLOSE_PROPOSAL':
			if (state.status !== 'proposal') return state;

			return { ...state, status: 'idle', original: null, proposal: null };
		case 'TEXT_EDITED':
			// A proposal, a wait or a note was about the text as it was.
			if (state.status === 'unavailable' || state.status === 'idle') return state;

			return { ...state, status: 'idle', original: null, proposal: null };
		default:
			return state;
	}
}
