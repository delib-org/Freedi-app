'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { SUGGESTIONS } from '@/constants/common';
import { toPlainText } from '@/lib/researchMode/toPlainText';
import { isAnswer } from '@/lib/researchMode/view';
import type { DocumentItemView, WordingView } from '@/lib/researchMode/viewTypes';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

interface WordingComposerProps {
  /** The wording it starts from, and improves on; absent for a first answer. */
  base?: WordingView;
  /** The question about the whole document it answers. */
  question?: DocumentItemView;
  /** The critique it should solve. */
  critique?: string;
  onClose: (newWordingId?: string) => void;
}

export default function WordingComposer({ base, question, critique, onClose }: WordingComposerProps) {
  const { t } = useTranslation();
  const { documentId, view, location, write, go, keepDraft, drafts } = useResearchMode();
  const [start] = useState(() => base ? toPlainText(base.text) : '');
  const draftKey = `wording:${base?.wordingId ?? question?.itemId}`;
  const ofQuestion = question !== undefined || (base !== undefined && isAnswer(view, base));
  const [text, setText] = useState(() => drafts().get(draftKey)?.text ?? start);
  const [isPosting, setIsPosting] = useState(false);
  const [existingId, setExistingId] = useState<string | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  useEffect(() => areaRef.current?.focus(), []);

  const trimmed = text.trim();
  const canPost = trimmed !== start && trimmed.length >= SUGGESTIONS.MIN_LENGTH && !isPosting;

  const close = (newWordingId?: string): void => {
    keepDraft(draftKey, null);
    onClose(newWordingId);
  };

  const post = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!canPost) return;
    setIsPosting(true);
    const result = await write(`/api/suggestions/${base?.paragraphId ?? question?.itemId}`, 'POST', {
      suggestedContent: trimmed,
      originalContent: start || question?.text,
      documentId,
      ...(base && { improvesOn: base.wordingId }),
    });
    setIsPosting(false);
    setExistingId(result.existingId ?? null);
    if (result.ok) close(result.id);
  };

  return (
    <form
      className={styles.composer}
      onSubmit={post}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        // The text waits for the next opening
        onClose();
      }}
    >
      <label htmlFor={id}>{t(question ? 'researchMode.suggestAnswer' : ofQuestion ? 'researchMode.improveAnswer' : 'researchMode.proposeWording')}</label>
      {critique && <blockquote className={styles.parent} dir="auto">{critique}</blockquote>}
      {critique && <p className={styles.help}>{t('researchMode.solveHelp')}</p>}
      <textarea
        ref={areaRef}
        id={id}
        dir="auto"
        rows={5}
        placeholder={t(critique ? 'researchMode.solveHelp' : ofQuestion ? 'researchMode.answerPlaceholder' : 'researchMode.proposeWording')}
        maxLength={SUGGESTIONS.MAX_LENGTH}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          keepDraft(draftKey, event.target.value === start ? null : { text: event.target.value });
        }}
      />
      {existingId && (
        <p role="alert" className={styles.help}>
          {t(ofQuestion ? 'researchMode.duplicateAnswer' : 'researchMode.duplicateWording')}{' '}
          <button type="button" className={styles.linkButton} onClick={() => go({ show: location.show, wording: existingId })}>
            {t('researchMode.openExisting')}
          </button>
        </p>
      )}
      {base && !critique && <p className={styles.help}>{t(ofQuestion ? 'researchMode.freshStartAnswer' : 'researchMode.freshStart')}</p>}
      <div className={styles.group}>
        <Button type="submit" disabled={!canPost} loading={isPosting}>
          {t('Post')}
        </Button>
        <Button variant="ghost" className={styles.key} onClick={() => close()}>
          {t('Cancel')}
        </Button>
      </div>
    </form>
  );
}
