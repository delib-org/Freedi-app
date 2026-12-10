'use client';

import { useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import { familyOfDocumentPath } from '@/lib/researchMode/documentsClient';
import MainAppLink from './MainAppLink';
import { listPath, publishedCount } from './paths';
import { useFamily } from './useFamily';
import researchStyles from '../ResearchMode.module.scss';
import styles from './Documents.module.scss';

/**
 * Above the title: the question this document answers, and the way to all of them.
 * Only when there is more than this document for the reader; nothing while loading or on error.
 */
export default function FamilyLine({ documentId }: { documentId: string }) {
  const { t } = useTranslation();
  const { family } = useFamily(familyOfDocumentPath(documentId));
  const [isWhole, setIsWhole] = useState(false);
  if (!family) return null;
  const here = family.documents.find((document) => document.documentId === documentId);
  const isPublished = here !== undefined && !here.isDraft;
  const hasSisters = family.questionId !== null && family.documents.length > 1;
  if (!isPublished && !hasSisters) return null;

  return (
    <nav className={clsx(researchStyles.section, styles.line)} aria-label={t('researchMode.docs.question')}>
      {hasSisters && (
        <>
          {/* Cut to one line; the whole sentence on tap, and always for a screen reader */}
          <p
            className={clsx(styles.lineQuestion, isWhole && styles['lineQuestion--whole'])}
            dir="auto"
            onClick={() => setIsWhole(!isWhole)}
          >
            {family.questionText}
          </p>
          <Link href={listPath(family.questionId ?? '', documentId)} className={clsx(researchStyles.linkButton, styles.lineKey)}>
            {t('researchMode.docs.all').replace('{n}', String(publishedCount(family)))}
          </Link>
        </>
      )}
      {/* In the main app: this document is an option, the question holds them all */}
      {isPublished && <MainAppLink statementId={documentId} what="document" />}
      {family.questionId && <MainAppLink statementId={family.questionId} what="question" />}
    </nav>
  );
}
