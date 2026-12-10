'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import { childrenOf, orderArguments } from '@/lib/researchMode/view';
import type { ArgumentView, Polarity, WordingView } from '@/lib/researchMode/viewTypes';
import ArgumentItem from './ArgumentItem';
import Icon from './Icon';
import { useSeenOrder } from './useSeenOrder';
import styles from './ResearchMode.module.scss';

const FILTER_ABOVE = 8;
const POLARITY_LABEL = { all: 'All', strengthen: 'Strengthen', critique: 'Critique' } as const;

interface ArgumentListProps {
  wording: WordingView;
  parentId: string;
  level: number;
}

export default function ArgumentList({ wording, parentId, level }: ArgumentListProps) {
  const { t } = useTranslation();
  const [only, setOnly] = useState<Polarity | 'all'>('all');
  const siblings = childrenOf(wording, parentId);
  const ordered = useSeenOrder(parentId, orderArguments(wording, siblings), ({ argumentId }) => argumentId);
  const shown = ordered.filter(({ counted }) => only === 'all' || counted === only);

  const list = (some: ArgumentView[]): React.ReactNode => (
    <ul className={clsx(styles.plain, styles.argumentList, level > 0 && styles.nested)}>
      {some.map((argument) => (
        <ArgumentItem key={argument.argumentId} wording={wording} argument={argument} level={level} />
      ))}
    </ul>
  );
  // Both sides at once, each in its own place
  const isSided = level === 0 && new Set(shown.map(({ counted }) => counted)).size > 1;

  return (
    <>
      {siblings.length > FILTER_ABOVE && (
        <div className={styles.group} role="group" aria-label={t('researchMode.arguments')}>
          {(['all', 'strengthen', 'critique'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={styles.chip}
              aria-pressed={only === value}
              onClick={() => setOnly(value)}
            >
              {t(POLARITY_LABEL[value])}
            </button>
          ))}
        </div>
      )}
      {isSided ? (
        <div className={styles.sides}>
          {(['strengthen', 'critique'] as const).map((side) => (
            <section key={side} className={styles[`side--${side}`]} aria-label={t(POLARITY_LABEL[side])}>
              <h5 className={styles.sideTitle}>
                <span className={styles.sign}>
                  <Icon name={side === 'critique' ? 'minus' : 'plus'} />
                </span>
                {t(POLARITY_LABEL[side])}
              </h5>
              {list(shown.filter(({ counted }) => counted === side))}
            </section>
          ))}
        </div>
      ) : (
        list(shown)
      )}
    </>
  );
}
