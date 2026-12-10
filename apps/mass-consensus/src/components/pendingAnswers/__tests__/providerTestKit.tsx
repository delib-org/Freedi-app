/**
 * Shared fixtures for the PendingAnswersProvider tests. The jest.mock calls
 * stay in each test file (jest hoists them per file).
 */

import { act, fireEvent, render, screen, type RenderResult } from '@testing-library/react';
import type { Statement } from '@freedi/shared-types';
import type { AnswerOutcome, PendingAnswerDraft } from '@/lib/pendingAnswers/types';
import { PendingAnswersProvider } from '../PendingAnswersProvider';
import { usePendingAnswers } from '../pendingAnswersContext';

export const ADDED: AnswerOutcome = { status: 'added', result: { kind: 'added' } };
export const SIMILAR = { statementId: 'existing-1', statement: 'Build a park' } as Statement;
export const SIMILAR_CHOICE: AnswerOutcome = {
  status: 'needsChoice',
  choice: { type: 'similar', similarStatements: [SIMILAR] },
};
export const SPLIT_CHOICE: AnswerOutcome = {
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

export function draftOf(text: string): PendingAnswerDraft {
  return {
    text,
    question: { questionId: 'q1', questionNumber: 1, questionText: 'What should we build?' },
    author: { userId: 'u1' },
    settings: { autoSplitMultiSuggestions: false, autoMergeSimilar: false },
  };
}

/** A promise the test settles by hand, to hold an answer in `checking`. */
export function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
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

export function tree(texts: string[]) {
  return (
    <PendingAnswersProvider>
      {texts.map((text) => (
        <SubmitButton key={text} text={text} />
      ))}
    </PendingAnswersProvider>
  );
}

export function renderProvider(texts: string[] = ['My answer']): RenderResult {
  return render(tree(texts));
}

/** Render again after the test changed the mocked pathname: the participant moved to another page. */
export async function navigate(view: RenderResult, texts: string[] = ['My answer']): Promise<void> {
  await act(async () => {
    view.rerender(tree(texts));
  });
}

export async function submit(text = 'My answer'): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByText(`submit ${text}`));
  });
}
