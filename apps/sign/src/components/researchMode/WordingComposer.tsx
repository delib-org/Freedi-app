'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { SUGGESTIONS } from '@/constants/common';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

interface WordingComposerProps {
  /** The wording it starts from, and improves on. */
  base: WordingView;
  onClose: (newWordingId?: string) => void;
}

function toPlainText(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');

  return body.textContent?.trim() ?? '';
}

export default function WordingComposer({ base, onClose }: WordingComposerProps) {
  const { t } = useTranslation();
  const { documentId, write, keepDraft, drafts } = useResearchMode();
  const [start] = useState(() => toPlainText(base.text));
  const [text, setText] = useState(() => drafts().get(`wording:${base.wordingId}`)?.text ?? start);
  const [isPosting, setIsPosting] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  useEffect(() => areaRef.current?.focus(), []);

  const trimmed = text.trim();
  const canPost = trimmed !== start && trimmed.length >= SUGGESTIONS.MIN_LENGTH && !isPosting;

  const close = (newWordingId?: string): void => {
    keepDraft(`wording:${base.wordingId}`, null);
    onClose(newWordingId);
  };

  const post = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!canPost) return;
    setIsPosting(true);
    const result = await write(`/api/suggestions/${base.paragraphId}`, 'POST', {
      suggestedContent: trimmed,
      originalContent: start,
      documentId,
      improvesOn: base.wordingId,
    });
    setIsPosting(false);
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
      <label htmlFor={id}>{t('researchMode.proposeWording')}</label>
      <textarea
        ref={areaRef}
        id={id}
        dir="auto"
        rows={5}
        maxLength={SUGGESTIONS.MAX_LENGTH}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          keepDraft(`wording:${base.wordingId}`, event.target.value === start ? null : { text: event.target.value });
        }}
      />
      <p className={styles.help}>{t('researchMode.freshStart')}</p>
      <div className={styles.actions}>
        <Button type="submit" size="small" disabled={!canPost} loading={isPosting}>
          {t('Post')}
        </Button>
        <Button size="small" variant="ghost" onClick={() => close()}>
          {t('Cancel')}
        </Button>
      </div>
    </form>
  );
}
