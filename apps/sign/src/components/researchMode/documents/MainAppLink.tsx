'use client';

import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import { MAIN_APP_URL } from '@/lib/mainApp';
import Icon from '../Icon';
import researchStyles from '../ResearchMode.module.scss';
import styles from './Documents.module.scss';

interface MainAppLinkProps {
  statementId: string;
  /** The question, or one of its documents (an option of the question there). */
  what: 'question' | 'document';
}

/** The same statement in the main app. */
export default function MainAppLink({ statementId, what }: MainAppLinkProps) {
  const { t } = useTranslation();

  return (
    <a href={`${MAIN_APP_URL}/statement/${statementId}`} className={clsx(researchStyles.linkButton, styles.lineKey)}>
      <Icon name="link" /> {t(what === 'question' ? 'researchMode.docs.openInMain' : 'researchMode.docs.openDocInMain')}
    </a>
  );
}
