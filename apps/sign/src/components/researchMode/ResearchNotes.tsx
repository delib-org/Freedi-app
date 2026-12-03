'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import { logError } from '@/lib/utils/errorHandling';
import styles from './ResearchMode.module.scss';

interface Note {
  statementId: string;
  statement: string;
}

/** Comments from before the mode: readable, not scored, and closed. */
export default function ResearchNotes({ paragraphId }: { paragraphId: string }) {
  const { t } = useTranslation();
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

  if (notes.length === 0) return null;

  return (
    <details className={styles.notes}>
      <summary>
        {t('researchMode.notes')} ({notes.length})
      </summary>
      <ul>
        {notes.map(({ statementId, statement }) => (
          <li key={statementId} dir="auto">{statement}</li>
        ))}
      </ul>
    </details>
  );
}
