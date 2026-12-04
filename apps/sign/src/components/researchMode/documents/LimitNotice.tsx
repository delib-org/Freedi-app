'use client';

import Link from 'next/link';
import { MAX_DOCUMENTS_PER_PERSON } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import type { FamilyView } from '@/types/documentFamily';
import { listPath, publishedCount } from './paths';
import researchStyles from '../ResearchMode.module.scss';

/** Nothing to fill: says the limit and leads to the list. */
export default function LimitNotice({ family, fromId }: { family: FamilyView; fromId: string }) {
  const { t } = useTranslation();

  return (
    <div className={researchStyles.plain}>
      <p role="status">{t('researchMode.docs.limit').replace('{n}', String(MAX_DOCUMENTS_PER_PERSON))}</p>
      {family.questionId && (
        <Link href={listPath(family.questionId, fromId)} className={researchStyles.linkButton}>
          {t('researchMode.docs.all').replace('{n}', String(publishedCount(family)))}
        </Link>
      )}
    </div>
  );
}
