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
  if (!family?.questionId || family.documents.length < 2) return null;

  return (
    <nav className={clsx(researchStyles.section, styles.line)} aria-label={t('researchMode.docs.question')}>
      {/* Cut to one line; the whole sentence on tap, and always for a screen reader */}
      <p
        className={clsx(styles.lineQuestion, isWhole && styles['lineQuestion--whole'])}
        dir="auto"
        onClick={() => setIsWhole(!isWhole)}
      >
        {family.questionText}
      </p>
      <Link href={listPath(family.questionId, documentId)} className={clsx(researchStyles.linkButton, styles.lineKey)}>
        {t('researchMode.docs.all').replace('{n}', String(publishedCount(family)))}
      </Link>
      <MainAppLink questionId={family.questionId} />
    </nav>
  );
}
