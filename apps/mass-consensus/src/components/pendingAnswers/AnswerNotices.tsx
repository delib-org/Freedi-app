'use client';

import { useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import SolutionPromptModal from '@/components/question/SolutionPromptModal';
import type { PendingAnswer } from '@/lib/pendingAnswers/types';
import AnswerChoiceDialog from './AnswerChoiceDialog';
import AnswerNotice from './AnswerNotice';
import { quietLine, refusalMessage } from './answerMessages';
import styles from './AnswerNotices.module.scss';
import type { PendingAnswersQueue } from './usePendingAnswersQueue';

export interface AnswerNoticesProps {
  queue: PendingAnswersQueue;
  /** The page on screen; a notice from another page carries its question tag. */
  pathname: string;
}

function isInProgress(answer: PendingAnswer): boolean {
  return answer.status === 'checking' || answer.status === 'saving';
}

function needsParticipant(answer: PendingAnswer): boolean {
  return answer.status === 'needsChoice' || answer.status === 'notAdded';
}

/**
 * The single place where everything about pending answers appears: the quiet
 * "checking" line, one notice per answer that needs the participant, and the
 * choice and edit screens they open. Sits above every participant route.
 */
export default function AnswerNotices({ queue, pathname }: AnswerNoticesProps) {
  const translator = useTranslation();
  const [choiceId, setChoiceId] = useState<string | null>(null);
  // A copy, not an id: the edit goes on even if the original leaves the list meanwhile
  const [editing, setEditing] = useState<PendingAnswer | null>(null);

  const { answers } = queue;
  const inProgressCount = answers.filter(isInProgress).length;
  const notices = answers.filter(needsParticipant);
  const findAnswer = (id: string | null): PendingAnswer | null =>
    answers.find((answer) => answer.id === id) ?? null;

  const closeChoiceThen = <Args extends unknown[]>(act: (...args: Args) => void) => {
    return (...args: Args) => {
      setChoiceId(null);
      act(...args);
    };
  };

  const handleEdit = (id: string) => {
    setChoiceId(null);
    setEditing(findAnswer(id));
    queue.beginEdit(id);
  };

  const handleEditEnd = () => {
    setEditing(null);
    queue.endEdit();
  };

  if (answers.length === 0 && !editing) return null;

  return (
    <>
      <div className={styles.layer}>
        {inProgressCount > 0 && (
          <p className={styles.quiet} role="status" aria-live="polite">
            <span className={styles.quiet__dot} aria-hidden="true" />
            {quietLine(inProgressCount, translator)}
          </p>
        )}
        {notices.length > 0 && (
          <ul className={styles.notices} aria-live="polite" aria-relevant="additions text">
            {notices.map((answer) => (
              <AnswerNotice
                key={answer.id}
                answer={answer}
                isFromAnotherPage={answer.pathname !== pathname}
                onChoose={setChoiceId}
                onEdit={handleEdit}
                onRetry={queue.retry}
                onClose={queue.dismiss}
              />
            ))}
          </ul>
        )}
      </div>

      <AnswerChoiceDialog
        answer={findAnswer(choiceId)}
        onClose={() => setChoiceId(null)}
        onSplit={closeChoiceThen(queue.splitChosen)}
        onKeepAsOne={closeChoiceThen(queue.keepAsOneChosen)}
        onMerge={closeChoiceThen(queue.mergeChosen)}
        onAddAsNew={closeChoiceThen(queue.addAsNewChosen)}
        onEdit={handleEdit}
      />

      {editing && (
        <SolutionPromptModal
          isOpen
          onClose={handleEditEnd}
          onSubmitted={handleEditEnd}
          question={editing.question}
          author={editing.author}
          settings={editing.settings}
          initialText={editing.text}
          notice={editing.refusal ? refusalMessage(editing.refusal, translator) : undefined}
          replacesId={editing.id}
        />
      )}
    </>
  );
}
