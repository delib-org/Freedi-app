'use client';

import { useId, useMemo, useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import { DiffView } from '@/components/versionControl/DiffView';
import { useUIStore } from '@/store/uiStore';
import { sanitizeHTML } from '@/lib/utils/sanitize';
import { allWordings, childrenOf, earlierOf, isWantedNotHolding, shortText, wordStateOf } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import ArgumentComposer from './ArgumentComposer';
import ArgumentList from './ArgumentList';
import { useAuthorName } from './AuthorName';
import { useResearchMode } from './ResearchModeProvider';
import WordingNumbers from './WordingNumbers';
import styles from './ResearchMode.module.scss';

interface WordingCardProps {
  wording: WordingView;
  current: WordingView | undefined;
  siblings: WordingView[];
  isOpen: boolean;
  onImprove: (base: WordingView) => void;
}

export function WordingStatus({ wording }: { wording: WordingView }) {
  const { t } = useTranslation();
  const state = wordStateOf(wording);
  const pending = wording.score?.pendingCount ?? 0;

  return (
    <span className={styles.status}>
      {isWantedNotHolding(wording) && (
        <span className={clsx(styles.badge, styles['badge--strong'])}>{t('researchMode.wantedNotHolding')}</span>
      )}
      <span className={clsx(styles.badge, styles[`badge--${state}`])}>{t(`researchMode.state.${state}`)}</span>
      {pending > 0 && (
        <span>
          {t('researchMode.waiting')}: {pending}
        </span>
      )}
    </span>
  );
}

export default function WordingCard({ wording, current, siblings, isOpen, onImprove }: WordingCardProps) {
  const { t, currentLanguage } = useTranslation();
  const authorName = useAuthorName();
  const { view, location, go, write, mayAct } = useResearchMode();
  const setEvaluation = useUIStore((state) => state.setEvaluation);
  const [isSaving, setIsSaving] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [showNumbers, setShowNumbers] = useState(false);
  const id = useId();
  const { wordingId, isCurrent } = wording;
  const html = useMemo(() => sanitizeHTML(wording.text), [wording.text]);
  const replacedText = isCurrent && view ? earlierOf(view, wording.paragraphId)[0] : undefined;
  const improved = view && allWordings(view).find((each) => each.wordingId === wording.improvesOn);
  const newer = siblings.filter((each) => each.improvesOn === wordingId);
  const isReadOnly = view?.writeBlock === 'frozen' || view?.writeBlock === 'readOnly';
  const liveArguments = wording.arguments.filter(({ isDeleted }) => !isDeleted);
  const canWithdraw = wording.isMine && !isCurrent && view?.writeBlock === null && liveArguments.length === 0 && wording.evaluators === 0;
  const canEvaluate = !isReadOnly && !wording.isMine;
  const open = (wordingIdToOpen: string): void =>
    go({ show: location.show, paragraph: wording.paragraphId, wording: wordingIdToOpen });

  const evaluate = async (value: 1 | -1): Promise<void> => {
    if (!mayAct() || isSaving) return;
    setIsSaving(true);
    const isWithdrawal = wording.myEvaluation === value;
    const path = `/api/suggestion-evaluations/${wordingId}`;
    const { ok } = isWithdrawal ? await write(path, 'DELETE') : await write(path, 'POST', { evaluation: value });
    if (ok && isCurrent) setEvaluation(wording.paragraphId, isWithdrawal ? null : value);
    setIsSaving(false);
  };

  return (
    <li id={`wording-${wordingId}`} className={styles.wording} tabIndex={-1}>
      <h4 className={styles.wordingTitle}>
        {t(isCurrent ? 'researchMode.currentWording' : 'researchMode.proposedWording')}
        {!isCurrent && <span className={styles.by} dir="auto">{authorName(wording)}</span>}
      </h4>
      {replacedText?.replacedAt && (
        <button type="button" className={styles.linkButton} onClick={() => open(replacedText.wordingId)}>
          {t('researchMode.replaced').replace('{date}', new Date(replacedText.replacedAt).toLocaleDateString(currentLanguage))}
        </button>
      )}
      {improved && (
        <button type="button" className={styles.linkButton} onClick={() => open(improved.wordingId)}>
          {t('researchMode.improvesOn').replace('{wording}', () => shortText(improved.text))}
        </button>
      )}
      {newer.map((each) => (
        <button key={each.wordingId} type="button" className={styles.linkButton} onClick={() => open(each.wordingId)}>
          {t('researchMode.improvedBy').replace('{wording}', () => shortText(each.text))}
        </button>
      ))}

      {showDiff && current ? (
        <DiffView currentText={current.text} proposedText={wording.text} />
      ) : isCurrent ? (
        <div className={styles.text} dir="auto" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        // Researchers write plain text; showing it as text cannot run anything
        <p className={styles.text} dir="auto">{wording.text}</p>
      )}

      {wording.note && (
        <p className={styles.help} dir="auto">
          {t('researchMode.notes')}: {wording.note}
        </p>
      )}

      <WordingStatus wording={wording} />

      {canEvaluate ? (
        <div className={styles.examine} role="group" aria-labelledby={`${id}-q`}>
          <span id={`${id}-q`} className={styles.question}>{t('researchMode.evaluateQuestion')}</span>
          <div className={styles.actions}>
            {([1, -1] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={styles.choiceButton}
                aria-pressed={wording.myEvaluation === value}
                disabled={isSaving}
                onClick={() => evaluate(value)}
              >
                {t(value === 1 ? 'researchMode.for' : 'researchMode.against')}
              </button>
            ))}
          </div>
        </div>
      ) : (
        wording.isMine && <p className={styles.help}>{t('researchMode.ownWording')}</p>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.linkButton}
          aria-expanded={showNumbers}
          onClick={() => setShowNumbers(!showNumbers)}
        >
          {t(showNumbers ? 'researchMode.hideNumbers' : 'researchMode.showNumbers')}
        </button>
        {!isCurrent && current && (
          <button
            type="button"
            className={styles.linkButton}
            aria-pressed={showDiff}
            onClick={() => setShowDiff(!showDiff)}
          >
            {t('researchMode.showDifferences')}
          </button>
        )}
        {view?.canPropose && !isReadOnly && (
          <button type="button" className={styles.linkButton} onClick={() => mayAct() && onImprove(wording)}>
            {t('researchMode.improveWording')}
          </button>
        )}
        {canWithdraw && !isWithdrawing && (
          <button type="button" className={styles.linkButton} onClick={() => setIsWithdrawing(true)}>
            {t('Delete')}
          </button>
        )}
        {canWithdraw && isWithdrawing && (
          <>
            <button
              type="button"
              className={styles.linkButton}
              autoFocus
              onClick={() => void write(`/api/suggestions/${wording.paragraphId}`, 'DELETE', { suggestionId: wordingId })}
            >
              {t('researchMode.confirmDelete')}
            </button>
            <button type="button" className={styles.linkButton} onClick={() => setIsWithdrawing(false)}>
              {t('Cancel')}
            </button>
          </>
        )}
      </div>
      {showNumbers && <WordingNumbers wording={wording} />}

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.linkButton}
          aria-expanded={isOpen}
          onClick={() =>
            isOpen ? go({ show: location.show, paragraph: wording.paragraphId }) : open(wordingId)
          }
        >
          {t('researchMode.arguments')} ({liveArguments.length})
        </button>
        {!isReadOnly && (
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => {
              if (!mayAct()) return;
              setIsAdding(true);
              if (!isOpen) open(wordingId);
            }}
          >
            {t('researchMode.addArgument')}
          </button>
        )}
      </div>
      {isAdding && (
        <ArgumentComposer parentId={wordingId} parentText={wording.text} onClose={() => setIsAdding(false)} />
      )}
      {isOpen &&
        (childrenOf(wording, wordingId).length === 0 ? (
          <p className={styles.help}>{t('researchMode.noArguments')}</p>
        ) : (
          <ArgumentList wording={wording} parentId={wordingId} level={0} />
        ))}
    </li>
  );
}
