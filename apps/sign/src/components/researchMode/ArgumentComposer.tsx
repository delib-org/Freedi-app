'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { shortText } from '@/lib/researchMode/view';
import type { ArgumentView, Polarity } from '@/lib/researchMode/viewTypes';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

const MAX_TEXT = 2000;
const MIN_TEXT = 3;

interface ArgumentComposerProps {
  parentId: string;
  parentText: string;
  /** Rewording an argument nobody tested yet. */
  editing?: ArgumentView;
  onClose: () => void;
}

export default function ArgumentComposer({ parentId, parentText, editing, onClose }: ArgumentComposerProps) {
  const { t } = useTranslation();
  const { location, write, go, keepDraft, drafts } = useResearchMode();
  const draftKey = editing ? `edit:${editing.argumentId}` : `answer:${parentId}`;
  const [draft] = useState(() => drafts().get(draftKey));
  const [polarity, setPolarity] = useState<Polarity | null>(draft?.polarity ?? editing?.chosen ?? null);
  const [text, setText] = useState(draft?.text ?? editing?.text ?? '');
  const [sourceUrl, setSourceUrl] = useState(draft?.sourceUrl ?? editing?.sourceUrl ?? '');
  const [isPosting, setIsPosting] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => firstRef.current?.focus(), []);

  const canPost = polarity !== null && text.trim().length >= MIN_TEXT && !isPosting;

  const isChanged =
    text !== (editing?.text ?? '') || sourceUrl !== (editing?.sourceUrl ?? '') || polarity !== (editing?.chosen ?? null);
  useEffect(() => {
    keepDraft(draftKey, isChanged ? { text, sourceUrl, polarity } : null);
  }, [keepDraft, draftKey, isChanged, text, sourceUrl, polarity]);

  const discard = (): void => {
    keepDraft(draftKey, null);
    onClose();
  };

  const post = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!canPost) return;
    setIsPosting(true);
    const body = { dialecticType: polarity, text, sourceUrl };
    const result = editing
      ? await write(`/api/research/arguments/${editing.argumentId}`, 'PUT', body)
      : await write('/api/research/arguments', 'POST', { ...body, parentId });
    setIsPosting(false);
    if (!result.ok) return;
    discard();
    // After the list has drawn it; what sits deeper than the list shows opens on its own
    requestAnimationFrame(() => {
      const added = document.getElementById(`argument-${result.id}`);
      if (added) added.focus();
      else if (result.id) go({ ...location, argument: result.id });
    });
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
      <fieldset className={styles.choice}>
        <legend>{t('researchMode.polarityQuestion').replace('{parent}', () => shortText(parentText))}</legend>
        {(['strengthen', 'critique'] as const).map((value, index) => (
          <label key={value} className={styles[`choice--${value}`]}>
            <input
              ref={index === 0 ? firstRef : undefined}
              type="radio"
              name={`${id}-polarity`}
              checked={polarity === value}
              onChange={() => setPolarity(value)}
            />
            {t(value === 'strengthen' ? 'Strengthen' : 'Critique')}
          </label>
        ))}
      </fieldset>
      <label htmlFor={`${id}-text`}>{t('researchMode.argument')}</label>
      <textarea
        id={`${id}-text`}
        dir="auto"
        rows={3}
        maxLength={MAX_TEXT}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <label htmlFor={`${id}-source`}>{t('researchMode.sourceLink')}</label>
      <input
        id={`${id}-source`}
        type="url"
        dir="ltr"
        placeholder="https://"
        value={sourceUrl}
        onChange={(event) => setSourceUrl(event.target.value)}
      />
      {polarity === null && text.trim() !== '' && <p className={styles.help}>{t('researchMode.choosePolarity')}</p>}
      <div className={styles.actions}>
        <Button type="submit" disabled={!canPost} loading={isPosting}>
          {t('Post')}
        </Button>
        <Button variant="ghost" onClick={discard}>
          {t('Cancel')}
        </Button>
      </div>
    </form>
  );
}
