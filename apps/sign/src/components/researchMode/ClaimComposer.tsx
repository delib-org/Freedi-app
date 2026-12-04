'use client';

import { useEffect, useId, useRef, useState } from 'react';
import clsx from 'clsx';
import { ResearchLink } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

const MAX_TEXT = 2000;
const MIN_TEXT = 3;

const WORDS = {
  [ResearchLink.question]: { label: 'researchMode.ask', placeholder: 'researchMode.askPlaceholder' },
  [ResearchLink.premise]: { label: 'researchMode.addPart', placeholder: 'researchMode.partPlaceholder' },
  [ResearchLink.note]: { label: 'researchMode.addProcess', placeholder: 'researchMode.processPlaceholder' },
  [ResearchLink.consequence]: { label: 'researchMode.addConsequence', placeholder: 'researchMode.consequencePlaceholder' },
} as const;
const ON_DOCUMENT = { label: 'researchMode.askDocument', placeholder: 'researchMode.askDocumentPlaceholder' } as const;

interface ClaimComposerProps {
  link: ResearchLink;
  parentId: string;
  onClose: (newId?: string) => void;
}

/** One sentence: a question, a part or a consequence. */
export default function ClaimComposer({ link, parentId, onClose }: ClaimComposerProps) {
  const { t } = useTranslation();
  const { documentId, write, keepDraft, drafts } = useResearchMode();
  const draftKey = `${link}:${parentId}`;
  const [text, setText] = useState(() => drafts().get(draftKey)?.text ?? '');
  const [isPosting, setIsPosting] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const { label, placeholder } = parentId === documentId && link === ResearchLink.question ? ON_DOCUMENT : WORDS[link];
  const isQuestion = link === ResearchLink.question;
  const isOnDocument = parentId === documentId;
  const canPost = text.trim().length >= MIN_TEXT && !isPosting;

  useEffect(() => areaRef.current?.focus(), []);

  const close = (newId?: string): void => {
    keepDraft(draftKey, null);
    onClose(newId);
  };

  const post = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!canPost) return;
    setIsPosting(true);
    const result = isOnDocument
      ? await write(`/api/research/documents/${documentId}/items`, 'POST', { text, link }, t('researchMode.tooMany'))
      : await write('/api/research/arguments', 'POST', { parentId, text, link });
    setIsPosting(false);
    if (result.ok) close(result.id);
  };

  return (
    <form
      className={clsx(styles.composer, isQuestion && styles.questionForm)}
      onSubmit={post}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        // The text waits for the next opening
        onClose();
      }}
    >
      <label htmlFor={id}>{t(label)}</label>
      <textarea
        ref={areaRef}
        id={id}
        dir="auto"
        rows={2}
        maxLength={MAX_TEXT}
        placeholder={t(placeholder)}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          keepDraft(draftKey, { text: event.target.value });
        }}
      />
      {isQuestion && <p className={styles.help}>{t(isOnDocument ? 'researchMode.hint.docQuestions' : 'researchMode.hint.ask')}</p>}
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
