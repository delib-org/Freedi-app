/**
 * @jest-environment jsdom
 */

import { act, fireEvent, screen } from '@testing-library/react';
import type { Toast } from '@/components/shared/Toast';
import * as pipeline from '@/lib/pendingAnswers/answerPipeline';
import type { AnswerOutcome } from '@/lib/pendingAnswers/types';
import { ADDED, SIMILAR_CHOICE, deferred, navigate, renderProvider, submit } from './providerTestKit';

const mockShowToast = jest.fn<void, [Omit<Toast, 'id'>]>();
let mockPathname = '/s/survey/q/0';

jest.mock('next/navigation', () => ({ usePathname: () => mockPathname }));
// The answer box offers wording help; its API reaches the Firebase client, which jsdom cannot load.
jest.mock('@/lib/phrasing/phrasingApi', () => ({ requestPhrasingHelp: jest.fn() }));
jest.mock('@freedi/shared-i18n/next', () => {
  const translator = {
    t: (key: string) => key,
    tWithParams: (key: string, params: Record<string, string | number>) => `${key} ${JSON.stringify(params)}`,
  };

  return { useTranslation: () => translator };
});
jest.mock('@/components/shared/Toast', () => ({ useToast: () => ({ showToast: mockShowToast }) }));
jest.mock('@/components/shared/InlineMarkdown', () => ({
  __esModule: true,
  default: ({ text }: { text: string }) => <>{text}</>,
}));
// A factory, not an automock: loading the real module pulls in Firebase Auth
jest.mock('@/lib/pendingAnswers/answerPipeline', () => ({
  checkAnswer: jest.fn(),
  addAnswerAsNew: jest.fn(),
  mergeAnswer: jest.fn(),
  splitAnswer: jest.fn(),
  keepAnswerAsOne: jest.fn(),
}));

const mocked = jest.mocked(pipeline);

const KEEPALIVE = { keepalive: true };

beforeEach(() => {
  jest.clearAllMocks();
  mockPathname = '/s/survey/q/0';
  global.fetch = jest.fn().mockResolvedValue({ ok: true }) as unknown as typeof fetch;
  mocked.checkAnswer.mockReset().mockResolvedValue(ADDED);
  mocked.addAnswerAsNew.mockReset().mockResolvedValue(ADDED);
});

/** Open "Edit" on a similar choice, through the choice screen's "Back to Edit". */
function openEditFromChoice(): void {
  fireEvent.click(screen.getByText('mc.pendingAnswer.choose'));
  fireEvent.click(screen.getByText(/backToEdit/));
}

describe('PendingAnswersProvider: leaving the page', () => {
  it('saves a choice as written when it turns up after the participant already moved on', async () => {
    const check = deferred<AnswerOutcome>();
    mocked.checkAnswer.mockReturnValue(check.promise);
    const view = renderProvider();
    await submit();

    mockPathname = '/s/survey/complete';
    await navigate(view);
    await act(async () => check.resolve(SIMILAR_CHOICE));

    expect(mocked.addAnswerAsNew).toHaveBeenCalledTimes(1);
    expect(mocked.addAnswerAsNew).toHaveBeenCalledWith(expect.objectContaining({ text: 'My answer' }));
    expect(screen.queryByText('mc.pendingAnswer.choose')).not.toBeInTheDocument();
    expect(mockShowToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: 'mc.pendingAnswer.added' }));
  });

  it('adds only the edited text when the participant moves on with the edit open', async () => {
    mocked.checkAnswer.mockResolvedValueOnce(SIMILAR_CHOICE);
    const view = renderProvider();
    await submit();
    openEditFromChoice();

    mockPathname = '/s/survey/q/1';
    await navigate(view);

    expect(mocked.addAnswerAsNew).not.toHaveBeenCalled();
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'My answer, said better' } });
    await act(async () => {
      fireEvent.click(screen.getByText('Add Your Answer'));
    });

    expect(mocked.checkAnswer.mock.calls.map(([request]) => request.text)).toEqual([
      'My answer',
      'My answer, said better',
    ]);
    expect(mocked.addAnswerAsNew).not.toHaveBeenCalled();
  });

  it('saves the original as written when that edit is cancelled after moving on', async () => {
    mocked.checkAnswer.mockResolvedValueOnce(SIMILAR_CHOICE);
    const view = renderProvider();
    await submit();
    openEditFromChoice();
    mockPathname = '/s/survey/q/1';
    await navigate(view);

    await act(async () => {
      fireEvent.click(screen.getByText('Skip for now'));
    });

    expect(mocked.addAnswerAsNew).toHaveBeenCalledTimes(1);
    expect(mocked.addAnswerAsNew).toHaveBeenCalledWith(expect.objectContaining({ text: 'My answer' }));
  });

  it('keeps the edit open while the page unloads and saves the original', async () => {
    mocked.checkAnswer.mockResolvedValueOnce(SIMILAR_CHOICE);
    renderProvider();
    await submit();
    openEditFromChoice();

    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });

    // Back from the browser's page cache: the original was saved, the edit is still there
    expect(mocked.addAnswerAsNew).toHaveBeenCalledWith(expect.objectContaining({ text: 'My answer' }), KEEPALIVE);
    expect(screen.getByRole('textbox')).toHaveValue('My answer');
  });

  it('sends an answer still waiting its turn when the page unloads, and only once', async () => {
    mocked.checkAnswer.mockResolvedValueOnce(SIMILAR_CHOICE);
    const view = renderProvider(['first', 'second']);
    await submit('first');
    const busy = deferred<AnswerOutcome>();
    mocked.checkAnswer.mockReturnValueOnce(busy.promise);
    await submit('second');

    // "first" is now queued to be saved as written, behind the check of "second"
    mockPathname = '/s/survey/q/1';
    await navigate(view, ['first', 'second']);
    expect(mocked.addAnswerAsNew).not.toHaveBeenCalled();

    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });

    expect(mocked.addAnswerAsNew).toHaveBeenCalledTimes(1);
    expect(mocked.addAnswerAsNew).toHaveBeenCalledWith(expect.objectContaining({ text: 'first' }), KEEPALIVE);

    await act(async () => busy.resolve(ADDED));

    expect(mocked.addAnswerAsNew).toHaveBeenCalledTimes(1);
  });
});
