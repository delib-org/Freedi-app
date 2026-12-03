'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ReplacementBlock } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { DiffView } from '@/components/versionControl/DiffView';
import { isWaiting, replacementOf, replacementSteps, ReplacementStep, shortText, wordingsOf } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

const PERCENT = 100;

const STEP_SIGN = { met: '✓', open: '○', later: '·' } as const;

/** One line for a closed paragraph. */
export function ReplacementSummary({ paragraphId }: { paragraphId: string }) {
  const { t } = useTranslation();
  const { view } = useResearchMode();
  const replacement = view ? replacementOf(view, paragraphId) : undefined;
  if (!replacement?.candidateId) return null;
  if (replacement.isEligible) {
    return <span className={`${styles.badge} ${styles['badge--strong']}`}>{t('researchMode.eligible')}</span>;
  }

  const steps = replacementSteps(replacement);

  return (
    <span>
      {t('researchMode.replacement')}:{' '}
      {t('researchMode.stepsMet')
        .replace('{n}', String(steps.filter(({ state }) => state === 'met').length))
        .replace('{total}', String(steps.length))}
    </span>
  );
}

/** How far the leading wording is from becoming the text, and what stops it. */
export default function ReplacementStatus({ paragraphId }: { paragraphId: string }) {
  const { t } = useTranslation();
  const { view, location, go, write } = useResearchMode();
  const router = useRouter();
  const [isConfirming, setIsConfirming] = useState(false);
  const confirmRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  useEffect(() => {
    if (isConfirming) confirmRef.current?.focus();
  }, [isConfirming]);
  const cancel = (): void => {
    setIsConfirming(false);
    statusRef.current?.focus();
  };
  const replacement = view ? replacementOf(view, paragraphId) : undefined;
  if (!view || !replacement) return null;

  const wordings = wordingsOf(view, paragraphId);
  const current = wordings.find(({ isCurrent }) => isCurrent);
  const candidate = wordings.find(({ wordingId }) => wordingId === replacement.candidateId);
  // Deleted a moment ago: the server has not looked again yet
  if (!current || (replacement.candidateId && !candidate)) {
    return <p className={styles.help}>{t('researchMode.statusUnavailable')}</p>;
  }

  const { isClose, isEligible } = replacement;
  const steps = replacementSteps(replacement);
  const canConfirm = isEligible && view.isAdmin && view.writeBlock === null;

  const openWaiting = (wording: WordingView | undefined): void => {
    const argument = wording?.arguments.find((each) => isWaiting(wording, each));
    if (argument) go({ show: location.show, argument: argument.argumentId });
  };

  const sentence = (block: ReplacementBlock): React.ReactNode => {
    const text = t(`researchMode.block.${block}`);
    const waitingOn = block === 'waitingProposed' ? candidate : block === 'waitingCurrent' ? current : undefined;
    if (waitingOn) {
      return (
        <button type="button" className={styles.linkButton} onClick={() => openWaiting(waitingOn)}>
          {text.replace('{n}', String(waitingOn.score?.pendingCount ?? 0))}
        </button>
      );
    }
    if (block === 'notClear') {
      return text
        .replace('{pct}', String(Math.floor((replacement.probability ?? 0) * PERCENT)))
        .replace('{target}', String(Math.round(replacement.certaintyNeeded * PERCENT)));
    }

    return text;
  };

  const details = ({ name, blocks, state }: ReplacementStep): React.ReactNode[] => {
    const sentences = blocks.map(sentence);
    if (name !== 'stable' || isEligible) return sentences;
    const isPaused = replacement.blocks.some((block) => block === 'waitingProposed' || block === 'waitingCurrent');
    if (isClose && isPaused) sentences.push(t('researchMode.periodPaused'));
    if (state === 'open' || replacement.days > 0) {
      sentences.push(
        t('researchMode.periodRunning')
          .replace('{days}', String(replacement.days))
          .replace('{total}', String(replacement.totalDays))
      );
    }

    return sentences;
  };

  const confirm = async (): Promise<void> => {
    if (!candidate) return;
    setIsSaving(true);
    const { ok } = await write(`/api/research/paragraphs/${paragraphId}/replacement`, 'POST', {
      wordingId: candidate.wordingId,
    }, t('researchMode.replacementRefused'));
    setIsSaving(false);
    setIsConfirming(false);
    if (!ok) return;
    // The document's own text comes from the server
    router.refresh();
    go({ show: location.show, paragraph: paragraphId });
    requestAnimationFrame(() => document.getElementById(`wording-${candidate.wordingId}`)?.focus());
  };

  return (
    <div
      ref={statusRef}
      tabIndex={-1}
      className={styles.replacement}
      role="group"
      aria-label={t('researchMode.replacement')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !isConfirming) return;
        event.stopPropagation();
        cancel();
      }}
    >
      <h4 className={styles.wordingTitle}>
        {t('researchMode.replacement')}
        {isEligible && (
          <span className={`${styles.badge} ${styles['badge--strong']}`}>{t('researchMode.eligible')}</span>
        )}
        {candidate && (
          <span className={styles.by}>
            {t('researchMode.stepsMet')
              .replace('{n}', String(steps.filter(({ state }) => state === 'met').length))
              .replace('{total}', String(steps.length))}
          </span>
        )}
      </h4>
      {candidate && (
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => go({ show: location.show, paragraph: paragraphId, wording: candidate.wordingId })}
        >
          {t('researchMode.leading').replace('{wording}', () => shortText(candidate.text))}
        </button>
      )}
      {candidate ? (
        <ol className={styles.steps}>
          {steps.map((step) => (
            <li key={step.name} className={styles[`step--${step.state}`]}>
              <span className={styles.stepSign} aria-hidden="true">{STEP_SIGN[step.state]}</span>
              <span>
                <span className={styles.visuallyHidden}>{t(`researchMode.stepState.${step.state}`)}: </span>
                {t(`researchMode.step.${step.name}`).replace('{total}', String(replacement.totalDays))}
                {details(step).map((detail, index) => (
                  <span key={index} className={styles.stepDetail}>{detail}</span>
                ))}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.help}>{steps[0].blocks.map((block) => t(`researchMode.block.${block}`)).join(' ')}</p>
      )}
      {canConfirm && !isConfirming && (
        <Button onClick={() => setIsConfirming(true)}>
          {t('researchMode.confirmReplacement')}
        </Button>
      )}
      {canConfirm && isConfirming && candidate && (
        <div ref={confirmRef} tabIndex={-1} className={styles.composer} role="group" aria-label={t('researchMode.confirmReplacement')}>
          <DiffView currentText={current.text} proposedText={candidate.text} />
          <p className={styles.help}>{t('researchMode.confirmReplacementHelp')}</p>
          <div className={styles.actions}>
            <Button loading={isSaving} disabled={isSaving} onClick={() => void confirm()}>
              {t('researchMode.confirmReplacementYes')}
            </Button>
            <Button variant="ghost" onClick={cancel}>
              {t('Cancel')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
