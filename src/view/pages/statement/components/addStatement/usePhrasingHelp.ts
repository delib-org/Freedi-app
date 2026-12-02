import { useCallback, useEffect, useReducer, useRef } from 'react';
import { Statement } from '@freedi/shared-types';
import { requestPhrasingHelp } from '@/services/suggestionImprovement';
import type { FlowDraft } from './createStatementFlow';
import {
	initialPhrasingState,
	isLongEnoughToPhrase,
	phrasingReducer,
	type PhrasingStatus,
} from './phrasingHelpState';

interface UsePhrasingHelpOptions {
	parent: Statement | 'top';
	/** The text in the sheet right now. */
	draft: FlowDraft;
	/** B1, see isPhrasingHelpOffered. The host may flip it while the sheet is open. */
	isOffered: boolean;
}

export interface PhrasingHelpModel {
	status: PhrasingStatus;
	/** False hides the whole block. */
	isVisible: boolean;
	/** The entry point is active: offered, and the text reaches the minimum. */
	canAsk: boolean;
	/** The participant's text, as it was when they asked. */
	original: FlowDraft | null;
	proposal: FlowDraft | null;
	ask: () => void;
	/** Stop waiting; the text is unchanged. */
	cancel: () => void;
	/** Leave the proposal; whether its text is used is the sheet's business. */
	closeProposal: () => void;
}

/**
 * Runs phrasing help for the draft step of an add-answer sheet. A request is
 * made only when the participant asks. A request already sent when the host
 * turns the setting off still shows its proposal; one in flight when the sheet
 * closes, or that the participant cancelled, is dropped.
 */
export function usePhrasingHelp({
	parent,
	draft,
	isOffered,
}: UsePhrasingHelpOptions): PhrasingHelpModel {
	const [state, send] = useReducer(phrasingReducer, initialPhrasingState);
	const requestRef = useRef<AbortController | null>(null);
	const parentTitle = parent === 'top' ? undefined : parent.statement;
	const { title, description } = draft;

	useEffect(() => () => requestRef.current?.abort(), []);

	useEffect(() => {
		send({ type: 'DRAFT_EDITED' });
	}, [title, description]);

	const isIdle = state.status === 'idle' || state.status === 'same' || state.status === 'error';
	const canAsk = isOffered && isIdle && isLongEnoughToPhrase({ title, description });

	const ask = useCallback(() => {
		if (!canAsk) return;
		const asked: FlowDraft = { title: title.trim(), description: description.trim() };
		const controller = new AbortController();
		requestRef.current = controller;
		send({ type: 'ASK', draft: asked });
		void requestPhrasingHelp(
			{ title: asked.title, description: asked.description || undefined, parentTitle },
			controller.signal,
		).then((result) => {
			if (!controller.signal.aborted) send({ type: 'RESULT', result });
		});
	}, [canAsk, title, description, parentTitle]);

	const cancel = useCallback(() => {
		requestRef.current?.abort();
		send({ type: 'CANCEL' });
	}, []);

	const closeProposal = useCallback(() => send({ type: 'CLOSE_PROPOSAL' }), []);
	const isMidRequest = state.status === 'loading' || state.status === 'proposal';

	return {
		status: state.status,
		isVisible: isOffered || isMidRequest,
		canAsk,
		original: state.original,
		proposal: state.proposal,
		ask,
		cancel,
		closeProposal,
	};
}
