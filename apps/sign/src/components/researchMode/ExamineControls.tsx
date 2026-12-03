'use client';

import { useId, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import type { ArgumentView } from '@/lib/researchMode/viewTypes';
import Icon from './Icon';
import IconButton from './IconButton';
import { useResearchMode } from './ResearchModeProvider';
import { hint } from './hint';
import styles from './ResearchMode.module.scss';

const CHOICES = [
  { vote: 'endorse', value: 1, icon: 'check', tone: 'agree' },
  { vote: 'reject', value: -1, icon: 'cross', tone: 'disagree' },
  { vote: 'cannotJudge', value: 0, icon: 'question', tone: 'neutral' },
] as const;

/** The examinations, where the reader cannot add one. */
export function Tally({ argument, more }: { argument: ArgumentView; more?: string }) {
  const { t } = useTranslation();
  const label = `${t('researchMode.endorse')}: ${argument.endorsements} · ${t('researchMode.reject')}: ${argument.rejections}`;

  return (
    <span className={styles.tally} role="img" aria-label={label} data-hint-tap="" {...hint(label, more)}>
      <Icon name="check" /> {argument.endorsements} <Icon name="cross" /> {argument.rejections}
    </span>
  );
}

export default function ExamineControls({ argument, isFocused }: { argument: ArgumentView; isFocused: boolean }) {
  const { t } = useTranslation();
  const { view, write, mayAct } = useResearchMode();
  const [isSaving, setIsSaving] = useState(false);
  const id = useId();

  if (argument.isMine || view?.writeBlock === 'frozen' || view?.writeBlock === 'readOnly') {
    return (
      <span className={styles.group}>
        {argument.isMine && <span className={styles.visuallyHidden}>{t('researchMode.ownArgument')}</span>}
        <Tally argument={argument} more={argument.isMine ? t('researchMode.ownArgument') : undefined} />
      </span>
    );
  }

  const choose = async (vote: string, value: number): Promise<void> => {
    if (!mayAct() || isSaving) return;
    setIsSaving(true);
    const path = `/api/research/arguments/${argument.argumentId}/examination`;
    if (argument.myVote === value) await write(path, 'DELETE');
    else await write(path, 'POST', { vote });
    setIsSaving(false);
  };

  return (
    <div className={styles.group} role="group" aria-labelledby={`${id}-q`}>
      <span id={`${id}-q`} className={isFocused ? styles.question : styles.visuallyHidden} data-hint-tap="" {...hint(t('researchMode.examineQuestion'), t('researchMode.examineHelp'))}>
        {t('researchMode.examineQuestion')}
      </span>
      <span className={styles.answers}>
      {CHOICES.map(({ vote, value, icon, tone }) => (
        <IconButton
          key={vote}
          icon={icon}
          tone={tone}
          isBoxed
          label={t(`researchMode.${vote}`)}
          more={t(`researchMode.hint.${vote}`)}
          count={value === 1 ? argument.endorsements : value === -1 ? argument.rejections : undefined}
          aria-pressed={argument.myVote === value}
          disabled={isSaving}
          onClick={() => choose(vote, value)}
        />
      ))}
      </span>
    </div>
  );
}
