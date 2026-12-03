'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import { childrenOf, orderArguments } from '@/lib/researchMode/view';
import type { Polarity, WordingView } from '@/lib/researchMode/viewTypes';
import ArgumentItem from './ArgumentItem';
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
      <ul className={clsx(styles.plain, level > 0 && styles.nested)}>
        {shown.map((argument) => (
          <ArgumentItem key={argument.argumentId} wording={wording} argument={argument} level={level} />
        ))}
      </ul>
    </>
  );
}
