'use client';

import { useId, useRef, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import Icon from './Icon';
import { useResearchMode } from './ResearchModeProvider';
import { hint } from './hint';
import styles from './ResearchMode.module.scss';

const CHOICES = ['instant', 'daily', 'none'] as const;

/** How often the reader gets email about this document. */
export default function FollowingChoice() {
  const { t, currentLanguage } = useTranslation();
  const { view, documentId, write } = useResearchMode();
  const [chosen, setChosen] = useState<string | null>(null);
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef('');
  const id = useId();
  if (!view?.following) return null;

  const choose = async (frequency: string): Promise<void> => {
    setChosen(frequency);
    latest.current = frequency;
    // In the order they were chosen, so the last one stays
    last.current = last.current.then(() =>
      write(`/api/research/documents/${documentId}/following`, 'PUT', { frequency, language: currentLanguage })
    );
    await last.current;
    if (latest.current === frequency) setChosen(null);
  };

  return (
    <div className={styles.field} {...hint(t('researchMode.following'))}>
      <Icon name="bell" />
      <label htmlFor={id} className={styles.visuallyHidden}>{t('researchMode.following')}</label>
      <select
        id={id}
        className={styles.select}
        value={chosen ?? view.following}
        onChange={(event) => {
          void choose(event.target.value);
        }}
      >
        {CHOICES.map((choice) => (
          <option key={choice} value={choice}>
            {t(`researchMode.following.${choice}`)}
          </option>
        ))}
      </select>
      <Icon name="chevron" className={styles.fieldArrow} />
    </div>
  );
}
