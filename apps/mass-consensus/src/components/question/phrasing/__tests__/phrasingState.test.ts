import { PHRASING_HELP } from '@/constants/common';
import {
  canAskFrom,
  initialPhrasingState,
  isSameWording,
  phrasingReducer,
  type PhrasingEvent,
  type PhrasingState,
} from '../phrasingState';

const run = (events: PhrasingEvent[], from: PhrasingState = initialPhrasingState): PhrasingState =>
  events.reduce(phrasingReducer, from);

const ASK: PhrasingEvent = { type: 'ASK', text: 'these IDIOTS must stop the buses!!!' };
const ok = (text: string): PhrasingEvent => ({ type: 'RESULT', result: { status: 'ok', text } });
const FAILED: PhrasingEvent = { type: 'RESULT', result: { status: 'error' } };

describe('isSameWording', () => {
  it('ignores case, spacing and end punctuation', () => {
    expect(isSameWording('More  benches in the park.', 'more benches in the park')).toBe(true);
    expect(isSameWording('עוד ספסלים בפארק!', 'עוד ספסלים בפארק')).toBe(true);
  });

  it('sees a real change', () => {
    expect(isSameWording('more benches', 'more benches in the park')).toBe(false);
  });
});

describe('phrasingReducer', () => {
  it('asks, then shows the proposal next to the text that was asked about', () => {
    const state = run([ASK, ok('Stop the bus service.')]);

    expect(state.status).toBe('proposal');
    expect(state.original).toBe('these IDIOTS must stop the buses!!!');
    expect(state.proposal).toBe('Stop the bus service.');
  });

  it('does not ask for empty text, or while a request or a proposal is open', () => {
    expect(run([{ type: 'ASK', text: '   ' }]).status).toBe('idle');
    expect(canAskFrom('loading')).toBe(false);
    expect(canAskFrom('proposal')).toBe(false);
    expect(canAskFrom('unavailable')).toBe(false);
    expect(run([ASK, { type: 'ASK', text: 'another text' }]).original).toBe(ASK.type === 'ASK' ? ASK.text : '');
  });

  it('the same wording becomes "already clear and neutral", with no proposal', () => {
    const state = run([{ type: 'ASK', text: 'More benches' }, ok('more benches.')]);

    expect(state.status).toBe('same');
    expect(state.proposal).toBeNull();
    expect(canAskFrom(state.status)).toBe(true);
  });

  it('cancel returns to idle and a late result is ignored', () => {
    const state = run([ASK, { type: 'CANCEL' }, ok('Stop the bus service.')]);

    expect(state.status).toBe('idle');
    expect(state.proposal).toBeNull();
  });

  it('closing the proposal returns to idle', () => {
    const state = run([ASK, ok('Stop the bus service.'), { type: 'CLOSE_PROPOSAL' }]);

    expect(state).toEqual(initialPhrasingState);
  });

  it('editing the text clears a proposal, a wait and "already clear"', () => {
    const edited: PhrasingEvent = { type: 'TEXT_EDITED' };

    expect(run([ASK, ok('Stop the bus service.'), edited]).status).toBe('idle');
    expect(run([ASK, ok('Stop the bus service.'), edited]).proposal).toBeNull();
    expect(run([ASK, edited, ok('Stop the bus service.')]).status).toBe('idle');
    expect(run([{ type: 'ASK', text: 'a b' }, ok('a b'), edited]).status).toBe('idle');
  });

  it('one failure offers a retry; failures in a row end as unavailable', () => {
    const once = run([ASK, FAILED]);
    expect(once.status).toBe('error');
    expect(canAskFrom(once.status)).toBe(true);

    const events = Array.from({ length: PHRASING_HELP.MAX_FAILURES_IN_A_ROW }, () => [ASK, FAILED]).flat();
    expect(run(events).status).toBe('unavailable');
  });

  it('a success resets the failure count', () => {
    const state = run([ASK, FAILED, ASK, ok('Stop the bus service.'), { type: 'CLOSE_PROPOSAL' }, ASK, FAILED]);

    expect(state.status).toBe('error');
  });

  it('unavailable stays unavailable, also after an edit', () => {
    const state = run([ASK, { type: 'RESULT', result: { status: 'unavailable' } }, { type: 'TEXT_EDITED' }, ASK]);

    expect(state.status).toBe('unavailable');
  });
});
