'use client';

import { useState } from 'react';
import { ResearchLink } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import type { DocumentItemView } from '@/lib/researchMode/viewTypes';
import { useAuthorName } from './AuthorName';
import ClaimComposer from './ClaimComposer';
import ConfirmKeys from './ConfirmKeys';
import Icon from './Icon';
import IconButton from './IconButton';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

const FIRST_SHOWN = 10;

function ProcessNote({ note }: { note: DocumentItemView }) {
  const { t, currentLanguage } = useTranslation();
  const authorName = useAuthorName();
  const { view, write } = useResearchMode();
  const [isDeleting, setIsDeleting] = useState(false);
  const canDelete = view?.writeBlock === null && (note.isMine || view.isAdmin);

  return (
    <li className={styles.processNote}>
      <span className={styles.name} dir="auto">{authorName(note)}</span>{' '}
      <time className={styles.help} dateTime={new Date(note.createdAt).toISOString()}>
        {new Date(note.createdAt).toLocaleDateString(currentLanguage)}
      </time>
      <p className={styles.argumentText} dir="auto">{note.text}</p>
      {canDelete && !isDeleting && <IconButton icon="trash" label={t('Delete')} onClick={() => setIsDeleting(true)} />}
      {isDeleting && (
        <ConfirmKeys
          yes={t('researchMode.confirmDelete')}
          onYes={() => void write(`/api/research/arguments/${note.itemId}`, 'DELETE')}
          onCancel={() => setIsDeleting(false)}
        />
      )}
    </li>
  );
}

/** Remarks about how the work is done: no score, no votes. */
export default function ProcessNotes({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { view, documentId, mayAct } = useResearchMode();
  const [isAdding, setIsAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  if (!view) return null;
  const { processNotes, writeBlock } = view;
  const canAdd = writeBlock === null || writeBlock === 'signIn';
  const shown = showAll ? processNotes : processNotes.slice(0, FIRST_SHOWN);

  return (
    <section
      id="process-notes"
      className={styles.panel}
      aria-label={t('researchMode.process')}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
    >
      <p className={styles.help}>{t(processNotes.length === 0 ? 'researchMode.noProcess' : 'researchMode.hint.process')}</p>
      {canAdd && !isAdding && (
        <button type="button" className={styles.add} onClick={() => mayAct() && setIsAdding(true)}>
          <Icon name="plus" /> {t('researchMode.addProcess')}
        </button>
      )}
      {isAdding && <ClaimComposer link={ResearchLink.note} parentId={documentId} onClose={() => setIsAdding(false)} />}
      <ul className={styles.plain}>
        {shown.map((note) => (
          <ProcessNote key={note.itemId} note={note} />
        ))}
      </ul>
      {shown.length < processNotes.length && (
        <Button variant="ghost" className={styles.key} onClick={() => setShowAll(true)}>
          {t('researchMode.showMore').replace('{n}', String(processNotes.length - shown.length))}
        </Button>
      )}
    </section>
  );
}
