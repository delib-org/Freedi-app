/**
 * @jest-environment jsdom
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Statement } from '@freedi/shared-types';
import type { Toast } from '@/components/shared/Toast';
import * as pipeline from '@/lib/pendingAnswers/answerPipeline';
import type { AnswerOutcome, PendingAnswerDraft } from '@/lib/pendingAnswers/types';
import { PendingAnswersProvider } from '../PendingAnswersProvider';
import { usePendingAnswers } from '../pendingAnswersContext';

const mockShowToast = jest.fn<void, [Omit<Toast, 'id'>]>();
let mockPathname = '/s/survey/q/0';

jest.mock('next/navigation', () => ({ usePathname: () => mockPathname }));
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

const ADDED: AnswerOutcome = { status: 'added', result: { kind: 'added' } };
const SIMILAR = { statementId: 'existing-1', statement: 'Build a park' } as Statement;
const SIMILAR_CHOICE: AnswerOutcome = {
  status: 'needsChoice',
  choice: { type: 'similar', similarStatements: [SIMILAR] },
};
const SPLIT_CHOICE: AnswerOutcome = {
  status: 'needsChoice',
  choice: {
    type: 'split',
    pieces: [
      { id: 'p0', title: 'Park', description: 'Build a park', originalText: 'park', isRemoved: false },
      { id: 'p1', title: 'Roads', description: 'Fix the roads', originalText: 'roads', isRemoved: false },
    ],
    pieceTargets: {},
    similarStatements: [SIMILAR],
  },
};

function draftOf(text: string): PendingAnswerDraft {
  return {
    text,
    question: { questionId: 'q1', questionNumber: 1, questionText: 'What should we build?' },
    author: { userId: 'u1' },
    settings: { autoSplitMultiSuggestions: false, autoMergeSimilar: false },
  };
}

/** A promise the test settles by hand, to hold an answer in `checking`. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

function SubmitButton({ text }: { text: string }) {
  const { submitAnswer } = usePendingAnswers();

  return <button onClick={() => submitAnswer(draftOf(text))}>{`submit ${text}`}</button>;
}

function renderProvider(texts: string[] = ['My answer']) {
  return render(
    <PendingAnswersProvider>
      {texts.map((text) => (
        <SubmitButton key={text} text={text} />
      ))}
    </PendingAnswersProvider>,
  );
}

async function submit(text = 'My answer'): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByText(`submit ${text}`));
  });
}

function toastMessages(): string[] {
  return mockShowToast.mock.calls.map(([toast]) => toast.message);
}

function isLeaveBlocked(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);

  return event.defaultPrevented;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPathname = '/s/survey/q/0';
  global.fetch = jest.fn().mockResolvedValue({ ok: true }) as unknown as typeof fetch;
  mocked.checkAnswer.mockResolvedValue(ADDED);
  mocked.addAnswerAsNew.mockResolvedValue(ADDED);
  mocked.mergeAnswer.mockResolvedValue({ status: 'added', result: { kind: 'merged' } });
  mocked.splitAnswer.mockResolvedValue({ status: 'added', result: { kind: 'addedMany', count: 2 } });
  mocked.keepAnswerAsOne.mockResolvedValue(SIMILAR_CHOICE);
});

describe('PendingAnswersProvider', () => {
  it('confirms at once, shows the quiet line while checking, then announces the result', async () => {
    const check = deferred<AnswerOutcome>();
    mocked.checkAnswer.mockReturnValue(check.promise);
    renderProvider();

    await submit();

    expect(toastMessages()).toEqual(['mc.pendingAnswer.received']);
    expect(screen.getByRole('status')).toHaveTextContent('mc.pendingAnswer.checking');
    expect(isLeaveBlocked()).toBe(true);

    await act(async () => check.resolve(ADDED));

    expect(toastMessages()).toEqual(['mc.pendingAnswer.received', 'mc.pendingAnswer.added']);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(isLeaveBlocked()).toBe(false);
  });

  it('checks one answer at a time, in the order submitted', async () => {
    const first = deferred<AnswerOutcome>();
    mocked.checkAnswer.mockReturnValueOnce(first.promise);
    renderProvider(['one', 'two']);

    await submit('one');
    await submit('two');

    expect(mocked.checkAnswer).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('mc.pendingAnswer.checkingMany {"count":2}');

    await act(async () => first.resolve(ADDED));

    expect(mocked.checkAnswer).toHaveBeenCalledTimes(2);
    expect(mocked.checkAnswer.mock.calls.map(([request]) => request.text)).toEqual(['one', 'two']);
  });

  it('opens the similar choice in place and merges on the participant\'s pick', async () => {
    mocked.checkAnswer.mockResolvedValue(SIMILAR_CHOICE);
    renderProvider();
    await submit();

    expect(screen.getByText('mc.pendingAnswer.similarTitle')).toBeInTheDocument();
    expect(screen.getByText('My answer')).toBeInTheDocument();
    expect(isLeaveBlocked()).toBe(true);

    fireEvent.click(screen.getByText('mc.pendingAnswer.choose'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getAllByText('mc.pendingAnswer.merge')[0]);
    });

    expect(mocked.mergeAnswer).toHaveBeenCalledWith(expect.objectContaining({ text: 'My answer' }), 'existing-1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(toastMessages()).toContain('mc.pendingAnswer.merged');
  });

  it('keeps the notice when the choice is closed without choosing', async () => {
    mocked.checkAnswer.mockResolvedValue(SIMILAR_CHOICE);
    renderProvider();
    await submit();

    fireEvent.click(screen.getByText('mc.pendingAnswer.choose'));
    fireEvent.click(screen.getByLabelText('Close'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('mc.pendingAnswer.choose')).toBeInTheDocument();
    expect(mocked.mergeAnswer).not.toHaveBeenCalled();
  });

  it('changes the same notice from the split choice to the similar choice on "keep as one"', async () => {
    mocked.checkAnswer.mockResolvedValue(SPLIT_CHOICE);
    renderProvider();
    await submit();

    expect(screen.getByText('mc.pendingAnswer.splitTitle {"count":2}')).toBeInTheDocument();
    fireEvent.click(screen.getByText('mc.pendingAnswer.choose'));
    await act(async () => {
      fireEvent.click(screen.getByText('mc.pendingAnswer.keepAsOne'));
    });

    expect(mocked.keepAnswerAsOne).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('mc.pendingAnswer.similarTitle')).toBeInTheDocument();
  });

  it('splits into the pieces the participant confirmed', async () => {
    mocked.checkAnswer.mockResolvedValue(SPLIT_CHOICE);
    renderProvider();
    await submit();

    fireEvent.click(screen.getByText('mc.pendingAnswer.choose'));
    await act(async () => {
      fireEvent.click(screen.getByText('mc.pendingAnswer.split {"count":2}'));
    });

    expect(mocked.splitAnswer.mock.calls[0][1].map((piece) => piece.id)).toEqual(['p0', 'p1']);
    expect(toastMessages()).toContain('mc.pendingAnswer.addedMany {"count":2}');
  });

  it('saves an ignored choice as written when the participant moves to another page', async () => {
    mocked.checkAnswer.mockResolvedValue(SIMILAR_CHOICE);
    const view = renderProvider();
    await submit();

    mockPathname = '/s/survey/complete';
    await act(async () => {
      view.rerender(
        <PendingAnswersProvider>
          <SubmitButton text="My answer" />
        </PendingAnswersProvider>,
      );
    });

    expect(mocked.addAnswerAsNew).toHaveBeenCalledWith(expect.objectContaining({ text: 'My answer' }));
    expect(mocked.mergeAnswer).not.toHaveBeenCalled();
    expect(screen.queryByText('mc.pendingAnswer.choose')).not.toBeInTheDocument();
  });

  it('sends an ignored choice with keepalive when the page is unloading', async () => {
    mocked.checkAnswer.mockResolvedValue(SIMILAR_CHOICE);
    renderProvider();
    await submit();

    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });

    expect(mocked.addAnswerAsNew).toHaveBeenCalledWith(expect.objectContaining({ text: 'My answer' }), {
      keepalive: true,
    });
  });

  it('keeps a refusal until closed, without blocking the participant from leaving', async () => {
    mocked.checkAnswer.mockResolvedValue({ status: 'notAdded', refusal: { reason: 'limit' } });
    renderProvider();
    await submit();

    expect(screen.getByText('mc.pendingAnswer.notAdded')).toBeInTheDocument();
    expect(screen.getByText('mc.pendingAnswer.reasonLimit')).toBeInTheDocument();
    expect(screen.queryByText('Edit')).not.toBeInTheDocument();
    expect(screen.queryByText('mc.pendingAnswer.tryAgain')).not.toBeInTheDocument();
    expect(isLeaveBlocked()).toBe(false);

    fireEvent.click(screen.getByText('Close'));

    expect(screen.queryByText('mc.pendingAnswer.notAdded')).not.toBeInTheDocument();
  });

  it('checks the answer again on "Try again" after a network failure', async () => {
    mocked.checkAnswer.mockResolvedValueOnce({ status: 'notAdded', refusal: { reason: 'network' } });
    renderProvider();
    await submit();

    await act(async () => {
      fireEvent.click(screen.getByText('mc.pendingAnswer.tryAgain'));
    });

    expect(mocked.checkAnswer).toHaveBeenCalledTimes(2);
    expect(toastMessages()).toContain('mc.pendingAnswer.added');
  });

  it('reopens the modal with the text and the reason on "Edit", and replaces the old notice on submit', async () => {
    mocked.checkAnswer.mockResolvedValueOnce({
      status: 'notAdded',
      refusal: { reason: 'minWords', count: 5 },
    });
    renderProvider(['Too short to count']);
    await submit('Too short to count');

    fireEvent.click(screen.getByText('Edit'));

    const textarea = screen.getByRole('textbox');
    expect(textarea).toHaveValue('Too short to count');
    expect(screen.getAllByText('mc.pendingAnswer.reasonMinWords {"count":5}')).toHaveLength(2);

    fireEvent.change(textarea, { target: { value: 'Now it is long enough to count' } });
    await act(async () => {
      fireEvent.click(screen.getByText('Add Your Answer'));
    });

    expect(mocked.checkAnswer.mock.calls[1][0].text).toBe('Now it is long enough to count');
    expect(screen.queryByText('mc.pendingAnswer.notAdded')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('tags a notice with its question number when it is shown on another page', async () => {
    const check = deferred<AnswerOutcome>();
    mocked.checkAnswer.mockReturnValue(check.promise);
    const view = renderProvider();
    await submit();

    mockPathname = '/s/survey/q/1';
    view.rerender(
      <PendingAnswersProvider>
        <SubmitButton text="My answer" />
      </PendingAnswersProvider>,
    );
    await act(async () => check.resolve({ status: 'notAdded', refusal: { reason: 'network' } }));

    expect(screen.getByText('mc.pendingAnswer.questionTag {"number":1}')).toBeInTheDocument();
  });

  it('ignores a second tap on the same choice', async () => {
    mocked.checkAnswer.mockResolvedValue(SIMILAR_CHOICE);
    const saving = deferred<AnswerOutcome>();
    mocked.addAnswerAsNew.mockReturnValue(saving.promise);
    renderProvider();
    await submit();

    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
      window.dispatchEvent(new Event('pagehide'));
    });

    expect(mocked.addAnswerAsNew).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
    await act(async () => saving.resolve(ADDED));
  });
});
