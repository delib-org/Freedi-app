'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import { logError } from '@/lib/utils/errorHandling';
import { shortText } from '@/lib/researchMode/view';
import Icon from './Icon';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

interface Note {
  statementId: string;
  statement: string;
  creatorId: string;
}

/** Comments from before the mode: readable, not scored, and closed. */
export default function ResearchNotes({ paragraphId }: { paragraphId: string }) {
  const { t } = useTranslation();
  const { view, write } = useResearchMode();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);

  useEffect(() => {
    let isCurrent = true;
    fetch(`/api/comments/${paragraphId}`)
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { comments: Note[] };
        if (isCurrent) setNotes(body.comments);
      })
      .catch((error: unknown) => logError(error, { operation: 'researchMode.notes', paragraphId }));

    return () => {
      isCurrent = false;
    };
  }, [paragraphId]);

  const remove = async (commentId: string): Promise<void> => {
    const { ok } = await write(`/api/comments/${paragraphId}`, 'DELETE', { commentId });
    setDeletingId(null);
    if (ok) setNotes((all) => all.filter(({ statementId }) => statementId !== commentId));
  };

  if (notes.length === 0) return null;

  return (
    <details>
      <summary className={styles.summary}>
        <Icon name="note" /> {t('researchMode.notes')} ({notes.length})
      </summary>
      <ul>
        {notes.map(({ statementId, statement, creatorId }) => (
          <li key={statementId}>
            <span dir="auto">{statement}</span>{' '}
            {creatorId === view?.myId &&
              (deletingId === statementId ? (
                <>
                  <button type="button" className={styles.linkButton} autoFocus onClick={() => void remove(statementId)}>
                    {t('researchMode.confirmDelete')}
                  </button>{' '}
                  <button type="button" className={styles.linkButton} onClick={() => setDeletingId(null)}>
                    {t('Cancel')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={styles.linkButton}
                  aria-label={`${t('Delete')}: ${shortText(statement)}`}
                  onClick={() => setDeletingId(statementId)}
                >
                  {t('Delete')}
                </button>
              ))}
          </li>
        ))}
      </ul>
    </details>
  );
}
