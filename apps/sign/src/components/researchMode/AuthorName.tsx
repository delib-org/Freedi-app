'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import type { AuthorView } from '@/lib/researchMode/viewTypes';

export function useAuthorName(): (author: AuthorView) => string {
  const { t } = useTranslation();

  return ({ isMine, authorName, authorNumber }) =>
    isMine
      ? t('researchMode.yours')
      : (authorName ?? t('researchMode.researcherNumber').replace('{n}', String(authorNumber)));
}
