'use client';

import { useId, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import type { ArgumentView } from '@/lib/researchMode/viewTypes';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

const CHOICES = [
  { vote: 'endorse', value: 1 },
  { vote: 'reject', value: -1 },
  { vote: 'cannotJudge', value: 0 },
] as const;

export default function ExamineControls({ argument }: { argument: ArgumentView }) {
  const { t } = useTranslation();
  const { view, write, mayAct } = useResearchMode();
  const [isSaving, setIsSaving] = useState(false);
  const id = useId();

  if (argument.isMine) return <p className={styles.help}>{t('researchMode.ownArgument')}</p>;
  if (view?.writeBlock === 'frozen' || view?.writeBlock === 'readOnly') return null;

  const choose = async (vote: string, value: number): Promise<void> => {
    if (!mayAct() || isSaving) return;
    setIsSaving(true);
    const path = `/api/research/arguments/${argument.argumentId}/examination`;
    if (argument.myVote === value) await write(path, 'DELETE');
    else await write(path, 'POST', { vote });
    setIsSaving(false);
  };

  return (
    <div className={styles.examine} role="group" aria-labelledby={`${id}-q`} aria-describedby={`${id}-h`}>
      <span id={`${id}-q`} className={styles.question}>{t('researchMode.examineQuestion')}</span>
      <div className={styles.actions}>
        {CHOICES.map(({ vote, value }) => (
          <button
            key={vote}
            type="button"
            className={styles.choiceButton}
            aria-pressed={argument.myVote === value}
            disabled={isSaving}
            onClick={() => choose(vote, value)}
          >
            {t(`researchMode.${vote}`)}
          </button>
        ))}
      </div>
      <span id={`${id}-h`} className={styles.help}>{t('researchMode.examineHelp')}</span>
    </div>
  );
}
