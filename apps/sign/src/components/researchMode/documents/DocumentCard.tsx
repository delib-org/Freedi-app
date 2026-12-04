'use client';

import { useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import { deleteDraft } from '@/lib/researchMode/documentsClient';
import type { FamilyDocumentView, FamilyView } from '@/types/documentFamily';
import { useAuthorName } from '../AuthorName';
import MainAppLink from './MainAppLink';
import ConfirmKeys from '../ConfirmKeys';
import DocumentEvaluation from './DocumentEvaluation';
import researchStyles from '../ResearchMode.module.scss';
import styles from './Documents.module.scss';

function signed(value: number): string {
  const text = value.toFixed(2);

  return value > 0 ? `+${text}` : text;
}

interface DocumentCardProps {
  document: FamilyDocumentView;
  scale: FamilyView['scale'];
  isHere: boolean;
  showNumbers: boolean;
  isGuest: boolean;
  /** Readers, blocked people and a frozen family see no keys. */
  mayWrite: boolean;
  onSignIn: () => void;
  /** After my draft is deleted. */
  onChanged: () => void;
}

/** One document at a glance: what it is, who wrote it, how it starts, and whether I want it. */
export default function DocumentCard({ document, scale, isHere, showNumbers, isGuest, mayWrite, onSignIn, onChanged }: DocumentCardProps) {
  const { t, currentLanguage } = useTranslation();
  const authorName = useAuthorName();
  const [isDeleting, setIsDeleting] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const { documentId, title, excerpt, isDraft, createdAt, score, evaluatorCount } = document;

  const remove = async (): Promise<void> => {
    const answer = await deleteDraft(documentId);
    setIsDeleting(false);
    setHasFailed(!answer.ok);
    if (answer.ok) onChanged();
  };

  return (
    <li className={clsx(styles.card, isHere && styles['card--here'])} id={`document-${documentId}`}>
      {isDraft && <p className={researchStyles.name}>{t('researchMode.docs.draft')}</p>}
      {isHere && <p className={researchStyles.name}>{t('researchMode.docs.cameFrom')}</p>}
      <h3 dir="auto">{title}</h3>
      <p className={styles.meta}>
        <span>{authorName(document)}</span>
        <time dateTime={new Date(createdAt).toISOString()}>{new Date(createdAt).toLocaleDateString(currentLanguage)}</time>
      </p>
      {excerpt && <p className={styles.excerpt} dir="auto">{excerpt}</p>}
      {!isDraft && showNumbers && (
        <p className={styles.numbers}>
          {t('researchMode.evaluation')}:{' '}
          <bdi dir="ltr">{evaluatorCount > 0 ? `${signed(score)} (${evaluatorCount})` : t('researchMode.noEvaluations')}</bdi>
        </p>
      )}
      {!isDraft && (isGuest || mayWrite) && <DocumentEvaluation document={document} scale={scale} isGuest={isGuest} onSignIn={onSignIn} />}
      <div className={styles.cardKeys}>
        {isDraft ? (
          <>
            <Link href={`/doc/${documentId}/admin/editor`} className={clsx(researchStyles.linkButton, researchStyles.add)}>
              {t('researchMode.docs.editDraft')}
            </Link>
            {!isDeleting && (
              <button type="button" className={researchStyles.linkButton} onClick={() => setIsDeleting(true)}>
                {t('researchMode.docs.deleteDraft')}
              </button>
            )}
          </>
        ) : (
          <>
            <Link href={`/doc/${documentId}`} className={clsx(researchStyles.linkButton, researchStyles.add)}>
              {t('researchMode.docs.open')}
            </Link>
            <MainAppLink statementId={documentId} what="document" />
          </>
        )}
      </div>
      {hasFailed && <p role="alert" className={researchStyles.help}>{t('researchMode.notSaved')}</p>}
      {isDeleting && <ConfirmKeys yes={t('researchMode.confirmDelete')} onYes={() => void remove()} onCancel={() => setIsDeleting(false)} />}
    </li>
  );
}
