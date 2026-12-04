'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { joinPlainly } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { SUGGESTIONS } from '@/constants/common';
import { askDraft } from '@/lib/researchMode/askDraft';
import { toPlainText } from '@/lib/researchMode/toPlainText';
import type { ArgumentView, QuestionView, WordingView } from '@/lib/researchMode/viewTypes';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

const MAX_ANSWER = 1000;
const MAX_ARGUMENT = 2000;
const MIN_ANSWER = 3;

interface AnswerComposerProps {
  question: QuestionView;
  wording: WordingView;
  /** What it was asked about, when that is an argument: the reader's own. */
  argument?: ArgumentView;
  onClose: (newId?: string) => void;
}

/** A short answer first; then the new sentence, which the AI drafts and the person edits. */
export default function AnswerComposer({ question, wording, argument, onClose }: AnswerComposerProps) {
  const { t } = useTranslation();
  const { documentId, location, write, go, keepDraft, drafts } = useResearchMode();
  const answerKey = `reply:${question.questionId}`;
  const sentenceKey = `joined:${question.questionId}`;
  const [answer, setAnswer] = useState(() => drafts().get(answerKey)?.text ?? '');
  const [sentence, setSentence] = useState<string | null>(() => drafts().get(sentenceKey)?.text ?? null);
  const [isJoining, setIsJoining] = useState(false);
  const [isPlain, setIsPlain] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [existingId, setExistingId] = useState<string | null>(null);
  const answerRef = useRef<HTMLTextAreaElement>(null);
  const sentenceRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const asked = argument ? argument.text : wording.isCurrent ? toPlainText(wording.text) : wording.text;
  const hasSentence = sentence !== null;

  useEffect(() => {
    (hasSentence ? sentenceRef : answerRef).current?.focus();
  }, [hasSentence]);

  const keepSentence = (text: string): void => {
    setSentence(text);
    setExistingId(null);
    keepDraft(sentenceKey, { text });
  };
  const close = (newId?: string): void => {
    keepDraft(answerKey, null);
    keepDraft(sentenceKey, null);
    onClose(newId);
  };

  const join = async (): Promise<void> => {
    setIsJoining(true);
    const draft = await askDraft(question.questionId, 'join', answer);
    setIsJoining(false);
    const text = draft.state === 'ready' ? draft.texts[0] : undefined;
    setIsPlain(text === undefined);
    keepSentence(text ?? joinPlainly(asked, answer));
  };

  const post = async (text: string): Promise<void> => {
    setIsPosting(true);
    const fold = { answers: question.questionId, answerText: answer };
    const result = argument
      ? await write(`/api/research/arguments/${argument.argumentId}`, 'PUT', { ...fold, text })
      : await write(`/api/suggestions/${wording.paragraphId}`, 'POST', {
          ...fold,
          suggestedContent: text,
          originalContent: asked,
          documentId,
          improvesOn: wording.wordingId,
        });
    setIsPosting(false);
    setExistingId(result.existingId ?? null);
    if (result.ok) close(result.id);
  };

  const minSentence = argument ? MIN_ANSWER : SUGGESTIONS.MIN_LENGTH;
  const canContinue = answer.trim().length >= MIN_ANSWER && !isJoining;
  const canPost = hasSentence && sentence.trim().length >= minSentence && sentence.trim() !== asked && canContinue && !isPosting;

  return (
    <form
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault();
        if (canPost) void post(sentence.trim());
        else if (!hasSentence && canContinue) void join();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <label htmlFor={`${id}-answer`}>{t('researchMode.answerShort')}</label>
      <textarea
        ref={answerRef}
        id={`${id}-answer`}
        dir="auto"
        rows={2}
        maxLength={MAX_ANSWER}
        value={answer}
        onChange={(event) => {
          setAnswer(event.target.value);
          keepDraft(answerKey, { text: event.target.value });
        }}
      />
      {hasSentence && (
        <>
          <label htmlFor={`${id}-sentence`}>{t('researchMode.answerJoined')}</label>
          <textarea
            ref={sentenceRef}
            id={`${id}-sentence`}
            dir="auto"
            rows={4}
            maxLength={argument ? MAX_ARGUMENT : SUGGESTIONS.MAX_LENGTH}
            value={sentence}
            onChange={(event) => keepSentence(event.target.value)}
          />
          {isPlain && <p role="status" className={styles.help}>{t('researchMode.answerPlain')}</p>}
          <p className={styles.help}>{t(argument ? 'researchMode.answerArgumentHelp' : 'researchMode.answerHelp')}</p>
        </>
      )}
      {existingId && (
        <p role="alert" className={styles.help}>
          {t('researchMode.duplicateWording')}{' '}
          <button type="button" className={styles.linkButton} onClick={() => go({ show: location.show, wording: existingId })}>
            {t('researchMode.openExisting')}
          </button>
        </p>
      )}
      <div className={styles.group}>
        {hasSentence ? (
          <Button type="submit" disabled={!canPost} loading={isPosting}>
            {t(argument ? 'researchMode.answerArgument' : 'Post')}
          </Button>
        ) : (
          <Button type="submit" disabled={!canContinue} loading={isJoining}>
            {t(isJoining ? 'researchMode.answerJoining' : 'researchMode.answerContinue')}
          </Button>
        )}
        <Button variant="ghost" className={styles.key} onClick={() => close()}>
          {t('Cancel')}
        </Button>
      </div>
    </form>
  );
}
