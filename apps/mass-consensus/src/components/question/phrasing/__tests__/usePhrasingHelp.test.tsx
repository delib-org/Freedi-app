/**
 * @jest-environment jsdom
 */

import { act, renderHook } from '@testing-library/react';
import type { PhrasingHelpResult } from '@/lib/phrasing/phrasingApi';
import { usePhrasingHelp } from '../usePhrasingHelp';

const mockRequest = jest.fn();

jest.mock('@/lib/phrasing/phrasingApi', () => ({
  requestPhrasingHelp: (...args: unknown[]) => mockRequest(...args),
}));

interface Props {
  text: string;
  isTextValid?: boolean;
  isOffered?: boolean;
}

interface Pending {
  resolve: (result: PhrasingHelpResult) => void;
  signal: AbortSignal;
}

/** Each call waits until the test answers it. */
function holdRequests(): Pending[] {
  const pending: Pending[] = [];
  mockRequest.mockImplementation(
    (_request: unknown, signal: AbortSignal) =>
      new Promise<PhrasingHelpResult>((resolve) => pending.push({ resolve, signal }))
  );

  return pending;
}

const render = (initialProps: Props) =>
  renderHook(
    ({ text, isTextValid = true, isOffered = true }: Props) =>
      usePhrasingHelp({ text, questionText: 'How do we calm traffic?', isTextValid, isOffered }),
    { initialProps }
  );

async function answer(pending: Pending, result: PhrasingHelpResult) {
  await act(async () => {
    pending.resolve(result);
    await Promise.resolve();
  });
}

describe('usePhrasingHelp', () => {
  beforeEach(() => mockRequest.mockReset());

  it('makes no request until the participant asks', () => {
    const { result } = render({ text: 'close main st NOW!!!' });

    expect(mockRequest).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
    expect(result.current.canAsk).toBe(true);
  });

  it('asks with the trimmed text and the question, then shows the proposal', async () => {
    const pending = holdRequests();
    const { result } = render({ text: '  close main st NOW!!!  ' });

    act(() => result.current.ask());
    expect(result.current.status).toBe('loading');
    expect(mockRequest).toHaveBeenCalledWith(
      { text: 'close main st NOW!!!', questionText: 'How do we calm traffic?' },
      expect.any(AbortSignal)
    );

    await answer(pending[0], { status: 'ok', text: 'Close Main Street to cars.' });

    expect(result.current.status).toBe('proposal');
    expect(result.current.original).toBe('close main st NOW!!!');
    expect(result.current.proposal).toBe('Close Main Street to cars.');
  });

  it('cannot ask while the text is below the minimums or the help is off', () => {
    const short = render({ text: 'a', isTextValid: false });
    act(() => short.result.current.ask());
    expect(short.result.current.canAsk).toBe(false);

    const off = render({ text: 'close main street', isOffered: false });
    act(() => off.result.current.ask());
    expect(off.result.current.isVisible).toBe(false);

    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('cancel aborts the request and a late answer changes nothing', async () => {
    const pending = holdRequests();
    const { result } = render({ text: 'close main street' });

    act(() => result.current.ask());
    act(() => result.current.cancel());

    expect(pending[0].signal.aborted).toBe(true);
    expect(result.current.status).toBe('idle');

    await answer(pending[0], { status: 'ok', text: 'Close Main Street to cars.' });
    expect(result.current.status).toBe('idle');
    expect(result.current.proposal).toBeNull();
  });

  it('reports "same" when the wording comes back unchanged', async () => {
    const pending = holdRequests();
    const { result } = render({ text: 'Close Main Street to cars' });

    act(() => result.current.ask());
    await answer(pending[0], { status: 'ok', text: 'close main street to cars.' });

    expect(result.current.status).toBe('same');
    expect(result.current.proposal).toBeNull();
    expect(result.current.canAsk).toBe(true);
  });

  it('editing the text clears the proposal', async () => {
    const pending = holdRequests();
    const { result, rerender } = render({ text: 'close main st NOW!!!' });

    act(() => result.current.ask());
    await answer(pending[0], { status: 'ok', text: 'Close Main Street to cars.' });
    rerender({ text: 'close main st NOW!!! and the square' });

    expect(result.current.status).toBe('idle');
    expect(result.current.proposal).toBeNull();
  });

  it('editing the text while waiting aborts the request', () => {
    const pending = holdRequests();
    const { result, rerender } = render({ text: 'close main street' });

    act(() => result.current.ask());
    rerender({ text: 'close main street on fridays' });

    expect(pending[0].signal.aborted).toBe(true);
    expect(result.current.status).toBe('idle');
  });

  it('a failure offers a retry, and a second one in a row ends as unavailable', async () => {
    const pending = holdRequests();
    const { result } = render({ text: 'close main street' });

    act(() => result.current.ask());
    await answer(pending[0], { status: 'error' });
    expect(result.current.status).toBe('error');

    act(() => result.current.ask());
    await answer(pending[1], { status: 'error' });
    expect(result.current.status).toBe('unavailable');
    expect(result.current.canAsk).toBe(false);
  });

  it('a proposal already shown stays visible when the host turns the help off', async () => {
    const pending = holdRequests();
    const { result, rerender } = render({ text: 'close main st NOW!!!' });

    act(() => result.current.ask());
    await answer(pending[0], { status: 'ok', text: 'Close Main Street to cars.' });
    rerender({ text: 'close main st NOW!!!', isOffered: false });

    expect(result.current.isVisible).toBe(true);
  });

  it('aborts a request in flight when the box closes', () => {
    const pending = holdRequests();
    const { result, unmount } = render({ text: 'close main street' });

    act(() => result.current.ask());
    unmount();

    expect(pending[0].signal.aborted).toBe(true);
  });
});
