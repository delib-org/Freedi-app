'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { orderWordings, wordingsOf } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import FocusedArgument from './FocusedArgument';
import EarlierWordings from './EarlierWordings';
import ReplacementStatus, { ReplacementSummary } from './ReplacementStatus';
import ResearchNotes from './ResearchNotes';
import { useResearchMode } from './ResearchModeProvider';
import { useSeenOrder } from './useSeenOrder';
import WordingCard, { WordingStatus } from './WordingCard';
import WordingComposer from './WordingComposer';
import styles from './ResearchMode.module.scss';

const FIRST_SHOWN = 5;

interface ParagraphWordingsProps {
  paragraphId: string;
  /** The paragraph as the page shows it. */
  textAbove?: string;
}

/** The status line under a paragraph, and its wordings when opened. */
export default function ParagraphWordings({ paragraphId, textAbove }: ParagraphWordingsProps) {
  const { t } = useTranslation();
  const { view, status, location, go, refresh, mayAct } = useResearchMode();
  const [sort, setSort] = useState<'score' | 'newest'>('score');
  const [showAll, setShowAll] = useState(false);
  const [composing, setComposing] = useState<WordingView | null>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const isOpen = location.paragraph === paragraphId;
  const wordings = view ? wordingsOf(view, paragraphId) : [];
  const current = wordings.find((wording) => wording.isCurrent);
  const ordered = useSeenOrder(
    isOpen ? `open-${sort}` : 'closed',
    orderWordings(wordings, sort),
    ({ wordingId }) => wordingId
  );

  useEffect(() => {
    // Closed, also by Back; but never taken from whatever the reader moved to
    const isFree = document.activeElement === document.body && location.paragraph === undefined;
    if (wasOpen.current && !isOpen && isFree) openerRef.current?.focus({ preventScroll: true });
    wasOpen.current = isOpen;
  }, [isOpen, location.paragraph]);

  useEffect(() => {
    if (!isOpen || location.argument) return;
    const id = location.wording ? `wording-${location.wording}` : `wordings-${paragraphId}`;
    const target = document.getElementById(id);
    target?.scrollIntoView?.({ block: 'nearest' });
    if (location.wording && document.activeElement === document.body) target?.focus({ preventScroll: true });
  }, [isOpen, location.wording, location.argument, paragraphId]);

  if (status === 'loading' && !view) return <p className={styles.line}>{t('Loading...')}</p>;
  if (status === 'off') return null;
  if (!view) {
    return (
      <p className={styles.line}>
        {t('researchMode.statusUnavailable')}{' '}
        <button type="button" className={styles.linkButton} onClick={() => void refresh()}>
          {t('Retry')}
        </button>
      </p>
    );
  }
  if (!current) return null;

  const waitingHere = wordings.reduce((sum, { score }) => sum + (score?.pendingCount ?? 0), 0);
  const [currentFirst, ...proposals] = ordered;
  // The wording a link points at is never behind "show more"
  const shown = proposals.filter(
    ({ wordingId }, index) => showAll || index < FIRST_SHOWN || wordingId === location.wording
  );
  const close = (): void => go({ show: location.show });
  const goUp = (): void =>
    location.argument
      ? go({ show: location.show, paragraph: paragraphId, wording: location.wording })
      : close();

  const isReadOnly = view.writeBlock === 'frozen' || view.writeBlock === 'readOnly';
  const canPropose = view.canPropose && !isReadOnly;
  const argumentCount = wordings.reduce((sum, { arguments: all }) => sum + all.filter(({ isDeleted }) => !isDeleted).length, 0);
  const composer = composing && (
    <WordingComposer
      key={composing.wordingId}
      base={composing}
      onClose={(newWordingId) => {
        setComposing(null);
        if (newWordingId) go({ show: location.show, paragraph: paragraphId, wording: newWordingId });
      }}
    />
  );
  const card = (wording: WordingView): React.ReactNode => (
    <WordingCard
      key={wording.wordingId}
      wording={wording}
      current={current}
      siblings={wordings}
      isOpen={location.wording === wording.wordingId}
      onImprove={setComposing}
      textAbove={textAbove}
      composer={!wording.isCurrent && composing?.wordingId === wording.wordingId ? composer : undefined}
    />
  );

  return (
    <section
      id={`wordings-${paragraphId}`}
      className={styles.section}
      aria-label={t('researchMode.wordings')}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && isOpen) goUp();
      }}
    >
      <button
        ref={openerRef}
        type="button"
        className={`${styles.line} ${styles.disclosure}`}
        aria-expanded={isOpen}
        onClick={() => (isOpen ? close() : go({ show: location.show, paragraph: paragraphId }))}
      >
        <span>
          {t('researchMode.wordings')} ({wordings.length})
        </span>
        {!isOpen && (
          <span className={styles.facts}>
            <span className={styles.status}>
              {t('researchMode.currentWording')}: <WordingStatus wording={current} />
            </span>
            {waitingHere > 0 && (
              <span>
                {t('researchMode.waiting')}: {waitingHere}
              </span>
            )}
            <ReplacementSummary paragraphId={paragraphId} />
          </span>
        )}
      </button>

      {/* What can be done here is never behind a click */}
      {!isOpen && (
        <div className={styles.actions}>
          {canPropose && (
            <button
              type="button"
              className={styles.choiceButton}
              onClick={() => {
                if (!mayAct()) return;
                setComposing(current);
                go({ show: location.show, paragraph: paragraphId });
              }}
            >
              {t('researchMode.proposeWording')}
            </button>
          )}
          <button
            type="button"
            className={styles.choiceButton}
            onClick={() => go({ show: location.show, paragraph: paragraphId, wording: current.wordingId })}
          >
            {t('researchMode.arguments')} ({argumentCount})
          </button>
        </div>
      )}

      {isOpen && status === 'failed' && <p role="status" className={styles.help}>{t('researchMode.statusUnavailable')}</p>}
      {isOpen &&
        (location.argument ? (
          <FocusedArgument key={location.argument} argumentId={location.argument} />
        ) : (
          <>
            {composing?.isCurrent && composer}
            <ReplacementStatus paragraphId={paragraphId} />
            <ul className={styles.wordingList}>{card(currentFirst)}</ul>
            {proposals.length > 0 && (
              <div className={styles.listHead}>
                <h4 className={styles.wordingTitle}>
                  {t('researchMode.proposedWordings')} ({proposals.length})
                </h4>
                {proposals.length > 1 && (
                  <select
                    className={styles.select}
                    aria-label={t('researchMode.sort')}
                    value={sort}
                    onChange={(event) => setSort(event.target.value === 'newest' ? 'newest' : 'score')}
                  >
                    <option value="score">{t('researchMode.sortLeading')}</option>
                    <option value="newest">{t('Newest')}</option>
                  </select>
                )}
              </div>
            )}
            <ul className={styles.wordingList}>{shown.map(card)}</ul>
            {shown.length < proposals.length && (
              <Button variant="ghost" onClick={() => setShowAll(true)}>
                {t('researchMode.showMore').replace('{n}', String(proposals.length - shown.length))}
              </Button>
            )}
            {canPropose && !composing?.isCurrent && (
              <Button onClick={() => mayAct() && setComposing(current)}>{t('researchMode.proposeWording')}</Button>
            )}
            <EarlierWordings paragraphId={paragraphId} />
            <ResearchNotes paragraphId={paragraphId} />
          </>
        ))}
    </section>
  );
}
