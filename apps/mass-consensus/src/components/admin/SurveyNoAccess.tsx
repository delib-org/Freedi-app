'use client';

import Link from 'next/link';
import { useTranslation } from '@freedi/shared-i18n/next';
import styles from './SurveyNoAccess.module.scss';

/** Shown to a signed-in user who opens the admin link of a survey they do not manage. */
export default function SurveyNoAccess() {
  const { t } = useTranslation();

  return (
    <div className={styles.card}>
      <h1 className={styles.title}>{t('surveyNoAccessTitle')}</h1>
      <p className={styles.message}>{t('surveyNoAccessMessage')}</p>
      <Link className={styles.button} href="/admin/surveys">
        {t('backToSurveys')}
      </Link>
    </div>
  );
}
