'use client';

import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import { MAIN_APP_URL } from '@/lib/mainApp';
import Icon from '../Icon';
import researchStyles from '../ResearchMode.module.scss';
import styles from './Documents.module.scss';

/** The question in the main app, where the documents are its options. */
export default function MainAppLink({ questionId }: { questionId: string }) {
  const { t } = useTranslation();

  return (
    <a href={`${MAIN_APP_URL}/statement/${questionId}`} className={clsx(researchStyles.linkButton, styles.lineKey)}>
      <Icon name="link" /> {t('researchMode.docs.openInMain')}
    </a>
  );
}
