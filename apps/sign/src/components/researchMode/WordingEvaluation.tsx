'use client';

import { useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import { useUIStore } from '@/store/uiStore';
import { mayLead, rememberLead } from '@/lib/researchMode/lead';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import IconButton from './IconButton';
import { WishMeter } from './Meters';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

/** "Do you want this wording?": the wish, apart from whether it holds up. */
export default function WordingEvaluation({ wording }: { wording: WordingView }) {
  const { t } = useTranslation();
  const { documentId, view, write, mayAct, setLead } = useResearchMode();
  const setEvaluation = useUIStore((state) => state.setEvaluation);
  const [isSaving, setIsSaving] = useState(false);
  const isReadOnly = view?.writeBlock === 'frozen' || view?.writeBlock === 'readOnly';

  const evaluate = async (value: 1 | -1): Promise<void> => {
    if (!mayAct() || isSaving) return;
    setIsSaving(true);
    const isWithdrawal = wording.myEvaluation === value;
    const path = `/api/suggestion-evaluations/${wording.wordingId}`;
    const { ok } = isWithdrawal ? await write(path, 'DELETE') : await write(path, 'POST', { evaluation: value });
    if (ok && wording.isCurrent) setEvaluation(wording.paragraphId, isWithdrawal ? null : value);
    setIsSaving(false);
    if (!ok) return;
    const offers = !isWithdrawal && mayLead(documentId, wording, value) && !document.querySelector('[data-sentence] form');
    if (offers) rememberLead(documentId, wording.wordingId);
    setLead(offers ? { wordingId: wording.wordingId, value } : null);
  };

  return (
    <div className={styles.group} role="group" aria-label={t('researchMode.evaluateQuestion')}>
      {!isReadOnly && !wording.isMine && (
        <span className={styles.segments}>
        {([1, -1] as const).map((value) => (
          <IconButton
            key={value}
            tone={value === 1 ? 'agree' : 'disagree'}
            icon={value === 1 ? 'thumbUp' : 'thumbDown'}
            label={t(value === 1 ? 'researchMode.for' : 'researchMode.against')}
            more={t(value === 1 ? 'researchMode.hint.for' : 'researchMode.hint.against')}
            aria-pressed={wording.myEvaluation === value}
            disabled={isSaving}
            onClick={() => evaluate(value)}
          />
        ))}
        </span>
      )}
      <WishMeter wording={wording} />
    </div>
  );
}
