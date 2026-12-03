'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import { wordStateOf } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import styles from './ResearchMode.module.scss';

function signed(value: number): string {
  const text = value.toFixed(2);

  return value > 0 ? `+${text}` : text;
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** Each quantity on its own: wish and tests are never one number. */
export default function WordingNumbers({ wording }: { wording: WordingView }) {
  const { t } = useTranslation();
  const { score, evaluators } = wording;
  if (!score) return <p className={styles.help}>{t('researchMode.state.untested')}</p>;

  const isUntested = wordStateOf(wording) === 'untested';
  const rows: Array<[string, string]> = [
    ['evaluation', evaluators > 0 ? `${signed(score.evaluation)} (${evaluators})` : t('researchMode.noEvaluations')],
    ['corroboration', isUntested ? t('researchMode.state.untested') : percent(score.mean)],
    ...(isUntested
      ? []
      : [['likelyRange', `${percent(score.ciLow)}–${percent(score.ciHigh)}`] as [string, string]]),
    ['testing', score.evidenceMass.toFixed(1)],
    ['waiting', String(score.pendingCount)],
    ['combinedScore', signed(score.combined)],
  ];

  return (
    <dl className={styles.numbers}>
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{t(`researchMode.${name}`)}</dt>
          <dd>
            <bdi dir={/\d/.test(value) ? 'ltr' : undefined}>{value}</bdi>
          </dd>
          <dd className={styles.numberHelp}>{t(`researchMode.numberHelp.${name}`)}</dd>
        </div>
      ))}
    </dl>
  );
}
