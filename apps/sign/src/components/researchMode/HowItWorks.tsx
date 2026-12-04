'use client';

import { useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import Icon from './Icon';
import { hint } from './hint';
import styles from './ResearchMode.module.scss';

const STEPS = [
  ['how1', 'pencil'],
  ['how2', 'chatPlus'],
  ['how3', 'shieldCheck'],
  ['how4', 'thumbUp'],
  ['how5', 'swap'],
] as const;
const WIDE_ENOUGH = 600;
const HIDDEN_KEY = 'researchMode.howHidden';

function wasHidden(): boolean {
  try {
    // On a phone it would push the document off the screen
    return (window.localStorage.getItem(HIDDEN_KEY) ?? String(window.innerWidth < WIDE_ENOUGH)) === 'true';
  } catch {
    return false;
  }
}

/** The whole process in five steps: open until the reader closes it. */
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
      <summary className={styles.icon}>
        <Icon name="help" />
        <span className={styles.howTitle}>{t('researchMode.howTitle')}</span>
      </summary>
      <ol className={styles.howSteps}>
        {STEPS.map(([step, icon]) => (
          <li key={step} data-hint-tap="" tabIndex={0} {...hint(t(`researchMode.${step}.short`), t(`researchMode.${step}`))}>
            <Icon name={icon} />
            <span>{t(`researchMode.${step}.short`)}</span>
            <span className={styles.visuallyHidden}>{t(`researchMode.${step}`)}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
