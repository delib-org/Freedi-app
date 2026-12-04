'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ResearchLink, type ReplacementBlock } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { DiffView } from '@/components/versionControl/DiffView';
import { failedParts, isWaiting, partStateOf, replacementOf, replacementSteps, ReplacementStep, wordingsOf, wordStateOf, WordState } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import Icon from './Icon';
import { useResearchMode } from './ResearchModeProvider';
import { hint } from './hint';
import styles from './ResearchMode.module.scss';

const PERCENT = 100;
const HARDLY_TESTED: WordState[] = ['untested', 'early'];

const STEP_ICON = { met: 'check', open: 'target', later: 'clock' } as const;

/** The conditions as a row: done, missing now, later. */
function Steps({ steps, label, more }: { steps: ReplacementStep[]; label: string; more?: string }) {
  return (
    <span className={styles.progress} role="img" aria-label={label} {...hint(label, more)}>
      {steps.map(({ name, state }) => (
        <span key={name} className={styles[`progress--${state}`]} />
      ))}
    </span>
  );
}

function useStepsLabel(): (steps: ReplacementStep[]) => string {
  const { t } = useTranslation();

  return (steps) =>
    `${t('researchMode.replacement')}: ${t('researchMode.stepsMet')
      .replace('{n}', String(steps.filter(({ state }) => state === 'met').length))
      .replace('{total}', String(steps.length))}`;
}

/** What is missing now, for the popup. */
function useNow(): (steps: ReplacementStep[]) => string | undefined {
  const { t } = useTranslation();

  return (steps) => {
    const step = steps.find(({ state }) => state === 'open');

    return step && `${t('researchMode.stepState.open')}: ${t(`researchMode.step.${step.name}`).replace(' {total}', '')}`;
  };
}

/** For a closed paragraph. */
export function ReplacementSummary({ paragraphId }: { paragraphId: string }) {
  const { t } = useTranslation();
  const { view } = useResearchMode();
  const labelOf = useStepsLabel();
  const nowOf = useNow();
  const replacement = view ? replacementOf(view, paragraphId) : undefined;
  if (!replacement?.candidateId) return null;
  const steps = replacementSteps(replacement);

  return replacement.isEligible ? (
    <span className={styles.ready}>
      <Icon name="check" /> <span className={styles.roomy}>{t('researchMode.eligible')}</span>
    </span>
  ) : (
    <Steps steps={steps} label={labelOf(steps)} more={nowOf(steps)} />
  );
}

/** How far the leading wording is from becoming the text, and what stops it. */
export default function ReplacementStatus({ paragraphId }: { paragraphId: string }) {
  const { t } = useTranslation();
  const { view, location, go, write } = useResearchMode();
  const router = useRouter();
  const labelOf = useStepsLabel();
  const nowOf = useNow();
  const [isOpen, setIsOpen] = useState(false);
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
    const part = wording?.parts.find((each) => each.link === ResearchLink.premise && partStateOf(wording, each) === 'waiting');
    if (argument) go({ show: location.show, argument: argument.argumentId });
    else if (wording && part) go({ show: location.show, wording: wording.wordingId, part: part.partId });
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
    if (block === 'premise') {
      const part = candidate && failedParts(candidate)[0];

      return (
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => part && go({ show: location.show, wording: candidate.wordingId, part: part.partId })}
        >
          {text.replace('{part}', () => part?.text ?? '')}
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
    // A wide interval on the current side keeps even a well tested proposal from being clear
    if (blocks.includes('notClear') && HARDLY_TESTED.includes(wordStateOf(current))) {
      sentences.push(
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => go({ show: location.show, wording: current.wordingId })}
        >
          {t('researchMode.testCurrent')}
        </button>
      );
    }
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
      {candidate ? (
        <details className={styles.conditions} open={isOpen} onToggle={(event) => setIsOpen(event.currentTarget.open)}>
          <summary className={styles.conditionsHead}>
            <Icon name="swap" />
            <span className={styles.visuallyHidden}>{labelOf(steps)}</span>
            <Steps steps={steps} label={labelOf(steps)} more={nowOf(steps)} />
            {isEligible && <span className={styles.ready}>{t('researchMode.eligible')}</span>}
            <span className={styles.spacer} />
            <Icon name="chevron" className={styles.chevron} />
          </summary>
          <ol className={styles.steps}>
            {steps.map((step) => (
              <li key={step.name} className={styles[`step--${step.state}`]}>
                <Icon name={STEP_ICON[step.state]} />
                <span>
                  <span className={styles.visuallyHidden}>{t(`researchMode.stepState.${step.state}`)}: </span>
                  {t(`researchMode.step.${step.name}`).replace('{total}', String(replacement.totalDays))}
                </span>
              </li>
            ))}
          </ol>
        </details>
      ) : (
        <p className={styles.help}>{steps[0].blocks.map((block) => t(`researchMode.block.${block}`)).join(' ')}</p>
      )}
      {candidate &&
        steps.flatMap((step) =>
          details(step).map((detail, index) => (
            <p key={`${step.name}${index}`} className={styles.now}>
              <Icon name={step.name === 'stable' ? 'clock' : 'hourglass'} /> {detail}
            </p>
          ))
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
          <div className={styles.group}>
            <Button loading={isSaving} disabled={isSaving} onClick={() => void confirm()}>
              {t('researchMode.confirmReplacementYes')}
            </Button>
            <Button variant="ghost" className={styles.key} onClick={cancel}>
              {t('Cancel')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
