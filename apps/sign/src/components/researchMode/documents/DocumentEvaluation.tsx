'use client';

import { useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import { evaluateDocument, HTTP } from '@/lib/researchMode/documentsClient';
import { FACE_VALUES, THUMB_VALUES, type FamilyDocumentView, type FamilyView } from '@/types/documentFamily';
import IconButton from '../IconButton';
import type { IconName } from '../Icon';
import researchStyles from '../ResearchMode.module.scss';

interface Choice {
  value: number;
  icon: IconName;
  label: string;
  tone?: 'agree' | 'disagree';
}

/** Bad to good in reading order, each with its word (§17.8). */
function choicesOf(scale: FamilyView['scale']): Choice[] {
  if (scale === 'thumbs') {
    return THUMB_VALUES.map((value) =>
      value > 0
        ? { value, icon: 'thumbUp', label: 'researchMode.for', tone: 'agree' }
        : { value, icon: 'thumbDown', label: 'researchMode.against', tone: 'disagree' }
    );
  }

  return FACE_VALUES.map((value, index) => ({
    value,
    icon: `face${index + 1}` as IconName,
    label: `researchMode.docs.face.${index + 1}`,
  }));
}

interface DocumentEvaluationProps {
  document: FamilyDocumentView;
  scale: FamilyView['scale'];
  isGuest: boolean;
  onSignIn: () => void;
}

/** "Do you want this?" for a whole document. Pressed again, the choice is taken back. */
export default function DocumentEvaluation({ document, scale, isGuest, onSignIn }: DocumentEvaluationProps) {
  const { t } = useTranslation();
  const [mine, setMine] = useState<number | null>(document.myEvaluation);
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  if (document.isMine) return <p className={researchStyles.help}>{t('researchMode.ownWording')}</p>;

  const choose = async (value: number): Promise<void> => {
    if (isSaving) return;
    if (isGuest) {
      onSignIn();

      return;
    }
    const next = mine === value ? null : value;
    setIsSaving(true);
    setHasFailed(false);
    const answer = await evaluateDocument(document.documentId, next);
    setIsSaving(false);
    if (answer.ok) {
      setMine(next);
    } else if (answer.status === HTTP.UNAUTHORIZED) {
      onSignIn();
    } else {
      setHasFailed(true);
    }
  };

  return (
    <div className={researchStyles.group} role="group" aria-label={t('researchMode.evaluateQuestion')}>
      <span className={researchStyles.help}>{t('researchMode.evaluateQuestion')}</span>
      <span className={researchStyles.segments}>
        {choicesOf(scale).map(({ value, icon, label, tone }) => (
          <IconButton
            key={value}
            icon={icon}
            tone={tone}
            label={t(label)}
            more={mine === value ? t('researchMode.docs.removeEvaluation') : undefined}
            aria-pressed={mine === value}
            disabled={isSaving}
            onClick={() => void choose(value)}
          />
        ))}
      </span>
      {hasFailed && <span role="alert" className={researchStyles.help}>{t('researchMode.notSaved')}</span>}
    </div>
  );
}
