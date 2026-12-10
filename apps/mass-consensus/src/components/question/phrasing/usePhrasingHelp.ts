'use client';

import { useCallback, useEffect, useReducer, useRef } from 'react';
import { requestPhrasingHelp } from '@/lib/phrasing/phrasingApi';
import {
  canAskFrom,
  initialPhrasingState,
  phrasingReducer,
  type PhrasingStatus,
} from './phrasingState';

interface UsePhrasingHelpOptions {
  /** The text in the answer box right now. */
  text: string;
  /** The question being answered; context for the wording only. */
  questionText?: string;
  /** The text passes the same minimums as the "Add" button. */
  isTextValid: boolean;
  /** False when the host turned the help off on this question. */
  isOffered: boolean;
}

export interface PhrasingHelpModel {
  status: PhrasingStatus;
  /** False hides the whole block. */
  isVisible: boolean;
  /** The entry point is active: offered, and the text passes the minimums. */
  canAsk: boolean;
  /** The participant's text, as it was when they asked. */
  original: string | null;
  proposal: string | null;
  ask: () => void;
  /** Stop waiting; the text is unchanged. */
  cancel: () => void;
  /** Leave the proposal; whether its text is used is the caller's business. */
  closeProposal: () => void;
}

/**
 * Runs phrasing help for the add-answer box. A request is made only when the
 * participant asks, and nothing is ever submitted from here. Editing the text
 * drops a wait or a proposal: both were about the text as it was.
 */
export function usePhrasingHelp({
  text,
  questionText,
  isTextValid,
  isOffered,
}: UsePhrasingHelpOptions): PhrasingHelpModel {
  const [state, send] = useReducer(phrasingReducer, initialPhrasingState);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestRef.current?.abort(), []);

  useEffect(() => {
    requestRef.current?.abort();
    send({ type: 'TEXT_EDITED' });
  }, [text]);

  const canAsk = isOffered && isTextValid && canAskFrom(state.status);

  const ask = useCallback(() => {
    if (!canAsk) return;
    const asked = text.trim();
    const controller = new AbortController();
    requestRef.current = controller;
    send({ type: 'ASK', text: asked });
    void requestPhrasingHelp({ text: asked, questionText }, controller.signal).then((result) => {
      if (!controller.signal.aborted) send({ type: 'RESULT', result });
    });
  }, [canAsk, text, questionText]);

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
