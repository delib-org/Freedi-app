'use client';

import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import { evaluationResult, isWantedNotHolding, WordState, wordStateOf } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import Icon, { IconName } from './Icon';
import styles from './ResearchMode.module.scss';

const PERCENT = 100;
const HALF = 50;

const STATE_ICON: Record<WordState, IconName> = {
  untested: 'shield',
  early: 'shield',
  holding: 'shieldCheck',
  contested: 'shieldEven',
  refuted: 'shieldCross',
};

/** How much the wording is wanted: to one side of the middle or the other. */
export function WishMeter({ wording }: { wording: WordingView }) {
  const { t } = useTranslation();
  const result = evaluationResult(wording);
  const value = wording.score?.evaluation ?? 0;
  const label = `${t('researchMode.evaluation')}: ${t(`researchMode.evaluationResult.${result}`)} (${wording.evaluators})`;

  return (
    <span className={styles.meter} role="img" aria-label={label} title={label}>
      <span className={clsx(styles.track, styles['track--middle'])}>
        <span
          className={clsx(styles.fill, styles[value >= 0 ? 'fill--agree' : 'fill--disagree'])}
          style={{
            inlineSize: `${Math.abs(value) * HALF}%`,
            insetInlineStart: `${value >= 0 ? HALF : HALF - Math.abs(value) * HALF}%`,
          }}
        />
      </span>
      <span className={styles.count} aria-hidden="true">{wording.evaluators}</span>
    </span>
  );
}

/** How it holds up to its arguments; empty until one was examined. */
export function HoldsMeter({ wording, isShort = false }: { wording: WordingView; isShort?: boolean }) {
  const { t } = useTranslation();
  const state = wordStateOf(wording);
  const isFlagged = isWantedNotHolding(wording);
  const name = t(isFlagged ? 'researchMode.wantedNotHolding' : `researchMode.state.${state}`);
  const label = `${name}. ${t(`researchMode.stateMeaning.${isFlagged ? 'wantedNotHolding' : state}`)}`;

  return (
    <span className={clsx(styles.meter, styles[`meter--${state}`])} role="img" aria-label={label} title={label}>
      <Icon name={STATE_ICON[state]} />
      {!isShort && (
        <span className={clsx(styles.track, state === 'untested' && styles['track--empty'])}>
          {state !== 'untested' && (
            <span className={styles.fill} style={{ inlineSize: `${(wording.score?.mean ?? 0) * PERCENT}%` }} />
          )}
        </span>
      )}
      {isFlagged && <Icon name="flag" className={styles.flag} />}
    </span>
  );
}
