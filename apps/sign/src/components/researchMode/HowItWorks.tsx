'use client';

import { useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import styles from './ResearchMode.module.scss';

const STEPS = ['how1', 'how2', 'how3', 'how4', 'how5'] as const;
const HIDDEN_KEY = 'researchMode.howHidden';

function wasHidden(): boolean {
  try {
    return window.localStorage.getItem(HIDDEN_KEY) === 'true';
  } catch {
    return false;
  }
}

/** The whole process in five lines: open until the reader closes it. */
export default function HowItWorks() {
  const { t } = useTranslation();
  const [isHidden] = useState(wasHidden);

  return (
    <details
      className={styles.how}
      open={!isHidden}
      onToggle={(event) => {
        try {
          window.localStorage.setItem(HIDDEN_KEY, String(!event.currentTarget.open));
        } catch {
          // Storage is closed: it opens again next time
        }
      }}
    >
      <summary className={styles.summary}>{t('researchMode.howTitle')}</summary>
      <ol className={styles.howSteps}>
        {STEPS.map((step) => (
          <li key={step}>{t(`researchMode.${step}`)}</li>
        ))}
      </ol>
    </details>
  );
}
