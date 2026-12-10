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
  { vote: 'cannotJudge', value: 0, icon: 'question', tone: undefined },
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

interface ExamineControlsProps {
  argument: ArgumentView;
  isFocused: boolean;
  /** The reader wrote the new text an old critique came to. */
  isOwnCase?: boolean;
}

export default function ExamineControls({ argument, isFocused, isOwnCase = false }: ExamineControlsProps) {
  const { t } = useTranslation();
  const { view, write, mayAct } = useResearchMode();
  const [isSaving, setIsSaving] = useState(false);
  const id = useId();

  if (argument.isMine || isOwnCase || view?.writeBlock === 'frozen' || view?.writeBlock === 'readOnly') {
    return (
      <span className={styles.group}>
        {isOwnCase && !argument.isMine && <span className={styles.help}>{t('researchMode.ownWordingCarried')}</span>}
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

  const question = t(argument.isCarried ? 'researchMode.stillApplies' : 'researchMode.examineQuestion');
  const nameOf = (vote: string): string =>
    t(argument.isCarried && vote !== 'cannotJudge' ? `researchMode.stillApplies.${vote}` : `researchMode.${vote}`);
  const moreOf = (vote: string): string =>
    t(argument.isCarried && vote !== 'cannotJudge' ? (vote === 'reject' ? 'researchMode.hint.stillReject' : 'researchMode.carriedHelp') : `researchMode.hint.${vote}`);

  return (
    <div className={styles.group} role="group" aria-labelledby={`${id}-q`}>
      <span id={`${id}-q`} className={isFocused || argument.isCarried ? styles.question : styles.visuallyHidden} data-hint-tap="" {...hint(question, t(argument.isCarried ? 'researchMode.carriedHelp' : 'researchMode.examineHelp'))}>
        {question}
      </span>
      <span className={styles.segments}>
      {CHOICES.map(({ vote, value, icon, tone }) => (
        <IconButton
          key={vote}
          icon={icon}
          tone={tone}
          label={nameOf(vote)}
          more={moreOf(vote)}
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
