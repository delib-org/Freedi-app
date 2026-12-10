import { PHRASING_HELP } from '@/constants/common';
import type { PhrasingHelpResult } from '@/lib/phrasing/phrasingApi';

/**
 * Phrasing help ("Make it clear and neutral") as a pure state machine. The hook
 * (usePhrasingHelp) makes the request; this file decides what the participant
 * sees next. Nothing here submits or changes the answer.
 */
export type PhrasingStatus = 'idle' | 'loading' | 'proposal' | 'same' | 'error' | 'unavailable';

export interface PhrasingState {
  status: PhrasingStatus;
  /** The participant's text the request was made for. */
  original: string | null;
  proposal: string | null;
  failuresInARow: number;
}

export type PhrasingEvent =
  | { type: 'ASK'; text: string }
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

/** The states from which the participant may ask. */
export function canAskFrom(status: PhrasingStatus): boolean {
  return status === 'idle' || status === 'same' || status === 'error';
}

function comparable(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s.,;:!?…。،؛؟]+$/u, '');
}

/** Equal after trimming and ignoring case, spacing and end punctuation. */
export function isSameWording(a: string, b: string): boolean {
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
  const isSame = state.original === null || isSameWording(state.original, result.text);

  return {
    ...state,
    status: isSame ? 'same' : 'proposal',
    proposal: isSame ? null : result.text,
    failuresInARow: 0,
  };
}

export function phrasingReducer(state: PhrasingState, event: PhrasingEvent): PhrasingState {
  switch (event.type) {
    case 'ASK':
      if (!canAskFrom(state.status) || !event.text.trim()) return state;

      return { ...state, status: 'loading', original: event.text, proposal: null };
    case 'RESULT':
      return state.status === 'loading' ? onResult(state, event.result) : state;
    case 'CANCEL':
      return state.status === 'loading' ? { ...state, status: 'idle', original: null } : state;
    case 'CLOSE_PROPOSAL':
      if (state.status !== 'proposal') return state;

      return { ...state, status: 'idle', original: null, proposal: null };
    case 'TEXT_EDITED':
      // A proposal, a wait or "already clear and neutral" was about the text as it was.
      if (state.status === 'unavailable' || state.status === 'idle') return state;

      return { ...state, status: 'idle', original: null, proposal: null };
    default:
      return state;
  }
}
