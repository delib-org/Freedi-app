/**
 * @jest-environment jsdom
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import type { PhrasingHelpResult } from '@/lib/phrasing/phrasingApi';
import PhrasingHelp from '../PhrasingHelp';

const mockRequest = jest.fn();

jest.mock('@freedi/shared-i18n/next', () => ({
  useTranslation: () => ({ t: (key: string) => key, dir: 'ltr' }),
}));
jest.mock('@/lib/phrasing/phrasingApi', () => ({
  requestPhrasingHelp: (...args: unknown[]) => mockRequest(...args),
}));

const TEXT = 'these IDIOTS must stop the buses!!!';
const PROPOSAL = 'Stop the bus service.';
const onApply = jest.fn();

const show = (props: Partial<Parameters<typeof PhrasingHelp>[0]> = {}) =>
  render(<PhrasingHelp text={TEXT} isTextValid isOffered onApply={onApply} {...props} />);

async function askAndGet(result: PhrasingHelpResult) {
  mockRequest.mockResolvedValue(result);
  await act(async () => {
    fireEvent.click(screen.getByTestId('phrasing-ask'));
  });
}

describe('PhrasingHelp', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the entry point, disabled until the text passes the minimums', () => {
    const { rerender } = show({ isTextValid: false });
    expect(screen.getByTestId('phrasing-ask')).toBeDisabled();
    expect(screen.getByTestId('phrasing-ask')).toHaveTextContent('phrasing.ask');

    rerender(<PhrasingHelp text={TEXT} isTextValid isOffered onApply={onApply} />);
    expect(screen.getByTestId('phrasing-ask')).toBeEnabled();
  });

  it('shows nothing when the host turned the help off', () => {
    const { container } = show({ isOffered: false });

    expect(container).toBeEmptyDOMElement();
  });

  it('shows a wait with a way out', () => {
    mockRequest.mockReturnValue(new Promise(() => undefined));
    show();

    fireEvent.click(screen.getByTestId('phrasing-ask'));
    expect(screen.getByTestId('phrasing-loading')).toHaveTextContent('phrasing.loading');

    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.getByTestId('phrasing-ask')).toBeInTheDocument();
  });

  it('shows both wordings and applies nothing until the participant chooses', async () => {
    show();
    await askAndGet({ status: 'ok', text: PROPOSAL });

    const proposal = screen.getByTestId('phrasing-proposal');
    expect(proposal).toHaveTextContent(TEXT);
    expect(proposal).toHaveTextContent(PROPOSAL);
    expect(onApply).not.toHaveBeenCalled();
  });

  it.each([
    ['phrasing-use', 'use'],
    ['phrasing-edit', 'edit'],
  ])('%s hands the wording over and closes the proposal', async (testId, mode) => {
    show();
    await askAndGet({ status: 'ok', text: PROPOSAL });

    fireEvent.click(screen.getByTestId(testId));

    expect(onApply).toHaveBeenCalledWith(PROPOSAL, mode);
    expect(screen.queryByTestId('phrasing-proposal')).not.toBeInTheDocument();
  });

  it('"keep my wording" closes the proposal and changes nothing', async () => {
    show();
    await askAndGet({ status: 'ok', text: PROPOSAL });

    fireEvent.click(screen.getByTestId('phrasing-keep'));

    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByTestId('phrasing-ask')).toBeInTheDocument();
  });

  it('says so when the wording is already clear and neutral', async () => {
    show();
    await askAndGet({ status: 'ok', text: TEXT });

    expect(screen.getByTestId('phrasing-same')).toHaveTextContent('phrasing.same');
    expect(screen.getByTestId('phrasing-ask')).toBeEnabled();
  });

  it('offers a retry after an error, and says when the help is unavailable', async () => {
    show();
    await askAndGet({ status: 'error' });
    expect(screen.getByTestId('phrasing-error')).toHaveTextContent('phrasing.error');

    mockRequest.mockResolvedValue({ status: 'unavailable' });
    await act(async () => {
      fireEvent.click(screen.getByText('Try again'));
    });
    expect(screen.getByTestId('phrasing-unavailable')).toHaveTextContent('phrasing.unavailable');
  });
});
