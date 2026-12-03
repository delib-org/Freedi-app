'use client';

import { useId, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import { useUIStore } from '@/store/uiStore';
import { evaluationResult } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

/** "Do you want this wording?": the wish, apart from whether it holds up. */
export default function WordingEvaluation({ wording }: { wording: WordingView }) {
  const { t } = useTranslation();
  const { view, write, mayAct } = useResearchMode();
  const setEvaluation = useUIStore((state) => state.setEvaluation);
  const [isSaving, setIsSaving] = useState(false);
  const id = useId();
  const isReadOnly = view?.writeBlock === 'frozen' || view?.writeBlock === 'readOnly';
  const result = evaluationResult(wording);

  const evaluate = async (value: 1 | -1): Promise<void> => {
    if (!mayAct() || isSaving) return;
    setIsSaving(true);
    const isWithdrawal = wording.myEvaluation === value;
    const path = `/api/suggestion-evaluations/${wording.wordingId}`;
    const { ok } = isWithdrawal ? await write(path, 'DELETE') : await write(path, 'POST', { evaluation: value });
    if (ok && wording.isCurrent) setEvaluation(wording.paragraphId, isWithdrawal ? null : value);
    setIsSaving(false);
  };

  return (
    <div className={styles.block} role="group" aria-labelledby={`${id}-q`}>
      {isReadOnly || wording.isMine ? (
        <span id={`${id}-q`} className={styles.question}>{t('researchMode.evaluation')}</span>
      ) : (
        <>
          <span id={`${id}-q`} className={styles.question}>{t('researchMode.evaluateQuestion')}</span>
          <div className={styles.actions}>
            {([1, -1] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={`${styles.choiceButton} ${styles['choiceButton--wish']}`}
                aria-pressed={wording.myEvaluation === value}
                disabled={isSaving}
                onClick={() => evaluate(value)}
              >
                {t(value === 1 ? 'researchMode.for' : 'researchMode.against')}
              </button>
            ))}
          </div>
        </>
      )}
      {wording.isMine && !isReadOnly && <p className={styles.help}>{t('researchMode.ownWording')}</p>}
      <p className={styles.help}>
        {t(`researchMode.evaluationResult.${result}`)}
        {result !== 'none' && ` (${wording.evaluators})`}
      </p>
    </div>
  );
}
