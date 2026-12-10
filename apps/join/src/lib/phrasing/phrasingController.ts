import { requestPhrasingHelp } from '@/lib/improveSuggestion';
import {
	canAskFrom,
	initialPhrasingState,
	isPhrasable,
	phrasingReducer,
	splitDraftText,
	type PhrasingEvent,
	type PhrasingState,
} from './phrasingState';

type PhrasingRequest = typeof requestPhrasingHelp;

export interface PhrasingController {
	getState: () => PhrasingState;
	/** The entry point is active for this text. */
	canAsk: (text: string) => boolean;
	/** Ask for a wording of `text`; `parentTitle` is the question being answered. */
	ask: (text: string, parentTitle?: string) => void;
	/** Stop waiting; the text is unchanged. */
	cancel: () => void;
	/** Leave the proposal; whether its text is used is the modal's business. */
	closeProposal: () => void;
	/** The writer typed: what was shown was about the old text. */
	textEdited: () => void;
	/** The modal is gone: drop a request still in flight. */
	dispose: () => void;
}

/**
 * Runs phrasing help for one open add-suggestion modal (the Mithril stand-in
 * for the React `usePhrasingHelp` hook). A request is made only when the
 * writer asks; one that was cancelled, outdated by typing, or still in flight
 * when the modal closes is dropped. `onChange` fires after every state change
 * so the view can redraw.
 */
export function createPhrasingController(
	onChange: () => void,
	request: PhrasingRequest = requestPhrasingHelp,
): PhrasingController {
	let state = initialPhrasingState;
	let inFlight: AbortController | null = null;
	let isDisposed = false;

	function send(event: PhrasingEvent): void {
		const next = phrasingReducer(state, event);
		if (next === state) return;
		state = next;
		if (!isDisposed) onChange();
	}

	function abortInFlight(): void {
		inFlight?.abort();
		inFlight = null;
	}

	function canAsk(text: string): boolean {
		return canAskFrom(state.status) && isPhrasable(splitDraftText(text));
	}

	return {
		getState: () => state,
		canAsk,
		ask(text, parentTitle) {
			if (isDisposed || !canAsk(text)) return;
			const draft = splitDraftText(text);
			const controller = new AbortController();
			inFlight = controller;
			send({ type: 'ASK', draft });
			void request(
				{ title: draft.title, description: draft.description || undefined, parentTitle },
				controller.signal,
			).then((result) => {
				if (controller.signal.aborted) return;
				inFlight = null;
				send({ type: 'RESULT', result });
			});
		},
		cancel() {
			abortInFlight();
			send({ type: 'CANCEL' });
		},
		closeProposal: () => send({ type: 'CLOSE_PROPOSAL' }),
		textEdited() {
			abortInFlight();
			send({ type: 'TEXT_EDITED' });
		},
		dispose() {
			isDisposed = true;
			abortInFlight();
		},
	};
}
