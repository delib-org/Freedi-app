'use client';

import { useState, useRef, useEffect } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import { isMeaningfulSuggestion, MIN_MEANINGFUL_WORDS } from '@freedi/shared-types';
import { usePendingAnswers } from '@/components/pendingAnswers/pendingAnswersContext';
import Modal from '@/components/shared/Modal';
import { VALIDATION } from '@/constants/common';
import type {
  PendingAnswerAuthor,
  PendingAnswerQuestion,
  PendingAnswerSettings,
} from '@/lib/pendingAnswers/types';
import { countWords } from '@/lib/utils/wordCount';
import InlineMarkdown from '../shared/InlineMarkdown';
import PhrasingHelp, { type PhrasingApplyMode } from './phrasing/PhrasingHelp';
import styles from './SolutionPromptModal.module.css';

interface SolutionPromptModalProps {
  isOpen: boolean;
  /** Closed without submitting (skip, escape, overlay). */
  onClose: () => void;
  /**
   * The participant pressed submit: the modal is closing and the answer is now
   * being checked in the background. It is not saved yet — and may be refused.
   */
  onSubmitted: () => void;
  question: PendingAnswerQuestion;
  author: PendingAnswerAuthor;
  /** Admin settings that steer what happens to the answer after submit */
  settings: PendingAnswerSettings;
  title?: string;
  /** When true, the modal asks for an answer before rating */
  requiresSolution?: boolean;
  /** "Edit" of a refused answer: the text to start from */
  initialText?: string;
  /** "Edit" of a refused answer: why it was refused, already translated */
  notice?: string;
  /** "Edit": the pending answer the new submission replaces */
  replacesId?: string;
}

const MAX_ROWS = 8;
const LINE_HEIGHT = 24;

/**
 * "Add an answer": takes the text and closes at once. Checking, splitting,
 * merging and saving run in the background (see PendingAnswersProvider), so
 * there is no loader, no choice and no success screen in here.
 */
export default function SolutionPromptModal({
  isOpen,
  onClose,
  onSubmitted,
  question,
  author,
  settings,
  title = 'Add Your Solution',
  requiresSolution = false,
  initialText = '',
  notice,
  replacesId,
}: SolutionPromptModalProps) {
  const { t } = useTranslation();
  const { submitAnswer } = usePendingAnswers();
  const [text, setText] = useState(initialText);
  const [isQuestionExpanded, setIsQuestionExpanded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  /** Where the focus goes once a suggested wording is in the box. */
  const [focusAfterWording, setFocusAfterWording] = useState<PhrasingApplyMode | null>(null);

  const { minWords } = settings;
  const characterCount = text.length;
  const hasWordMinimum = typeof minWords === 'number' && minWords > 0;
  const wordCount = countWords(text);
  const meetsWordMinimum = !hasWordMinimum || wordCount >= (minWords as number);
  // Keyboard noise ("ייי") must never reach the pool or be merged into an option
  const isMeaningful = isMeaningfulSuggestion(text);
  const isValid =
    characterCount >= VALIDATION.MIN_SOLUTION_LENGTH &&
    characterCount <= VALIDATION.MAX_SOLUTION_LENGTH &&
    meetsWordMinimum &&
    isMeaningful;

  // Start fresh each time the modal opens
  useEffect(() => {
    if (!isOpen) return;

    // Boot the suggestion functions while the participant types (cold start ~9 s).
    // Fire and forget: a failed warm-up only means the check may start cold.
    fetch('/api/statements/warm', { method: 'POST' }).catch(() => undefined);
    setText(initialText);
  }, [isOpen, initialText]);

  // Auto-grow textarea
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    textarea.style.height = 'auto';
    const maxHeight = LINE_HEIGHT * MAX_ROWS;
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`;
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [text, isOpen]);

  // The proposal's buttons are gone once it is applied; the focus must not be lost with them
  useEffect(() => {
    if (!focusAfterWording) return;

    (focusAfterWording === 'edit' ? textareaRef : submitRef).current?.focus();
    setFocusAfterWording(null);
  }, [focusAfterWording]);

  /** A suggested wording replaces the text in the box. It is never submitted from here. */
  const handleWording = (wording: string, mode: PhrasingApplyMode) => {
    setText(wording);
    setFocusAfterWording(mode);
  };

  const handleSubmit = () => {
    if (!isValid) return;

    submitAnswer({ text, question, author, settings, replacesId });
    setText('');
    onSubmitted();
  };

  const isCountInvalid =
    (characterCount > 0 && characterCount < VALIDATION.MIN_SOLUTION_LENGTH) ||
    characterCount > VALIDATION.MAX_SOLUTION_LENGTH;
  const modalTitle = requiresSolution ? t('Share Your Perspective First') : title;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={question.questionText ? undefined : modalTitle}
      ariaLabel={modalTitle}
      closeLabel={t('Close')}
    >
      <div className={styles.content}>
        {/* Question Context Banner */}
        {question.questionText && (
          <div className={styles.questionContext}>
            <span className={styles.questionLabel}>{t('Please add your answer to the following question:')}</span>
            <p className={`${styles.questionText} ${isQuestionExpanded ? styles.questionTextExpanded : ''}`}>
              {question.questionNumber !== undefined && (
                <span className={styles.questionNumber}>{question.questionNumber})</span>
              )}
              <InlineMarkdown text={question.questionText} />
            </p>
            {question.questionDescription && (
              <p className={`${styles.questionDescription} ${isQuestionExpanded ? styles.questionTextExpanded : ''}`}>
                <InlineMarkdown text={question.questionDescription} />
              </p>
            )}
            {question.questionDescription && (
              <button
                type="button"
                className={styles.expandButton}
                aria-expanded={isQuestionExpanded}
                onClick={() => setIsQuestionExpanded(!isQuestionExpanded)}
              >
                {isQuestionExpanded ? t('Show less') : t('Show more')}
              </button>
            )}
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={requiresSolution ? t('What\'s your idea?') : t('Type your answer here...')}
          className={styles.textarea}
          rows={2}
          maxLength={VALIDATION.MAX_SOLUTION_LENGTH}
          autoFocus
          data-autofocus
        />

        <div className={styles.charCount}>
          <span className={isCountInvalid ? styles.invalid : ''}>
            {characterCount}/{VALIDATION.MAX_SOLUTION_LENGTH}
          </span>
          {characterCount > 0 && characterCount < VALIDATION.MIN_SOLUTION_LENGTH && (
            <span className={styles.hint}> ({t('minimum')} {VALIDATION.MIN_SOLUTION_LENGTH} {t('characters')})</span>
          )}
          {hasWordMinimum && !meetsWordMinimum && (
            <span className={styles.hint}> ({t('minimum')} {minWords} {t('words')})</span>
          )}
          {characterCount >= VALIDATION.MIN_SOLUTION_LENGTH && meetsWordMinimum && !isMeaningful && (
            <span className={styles.hint}> ({t('minimum')} {MIN_MEANINGFUL_WORDS} {t('words')})</span>
          )}
        </div>

        <PhrasingHelp
          text={text}
          questionText={question.questionText}
          isTextValid={isValid}
          isOffered={settings.phrasingHelp !== false}
          onApply={handleWording}
        />

        {notice && <p className={styles.error}>{notice}</p>}

        <div className={styles.actions}>
          <button
            type="button"
            ref={submitRef}
            className={styles.primaryButton}
            onClick={handleSubmit}
            disabled={!isValid}
          >
            {t('Add Your Answer')}
          </button>
          <span className={styles.orSeparator}>— {t('or')} —</span>
          <button
            type="button"
            className={styles.cancelButton}
            onClick={onClose}
          >
            {t('Skip for now')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
