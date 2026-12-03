'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { orderWordings, replacementOf, wordingsOf } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import FocusedArgument from './FocusedArgument';
import EarlierWordings from './EarlierWordings';
import ReplacementStatus from './ReplacementStatus';
import ResearchNotes from './ResearchNotes';
import { useResearchMode } from './ResearchModeProvider';
import { useSeenOrder } from './useSeenOrder';
import WordingCard, { WordingStatus } from './WordingCard';
import WordingComposer from './WordingComposer';
import styles from './ResearchMode.module.scss';

const FIRST_SHOWN = 5;

/** The status line under a paragraph, and its wordings when opened. */
export default function ParagraphWordings({ paragraphId }: { paragraphId: string }) {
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

  // The wording a link points at is never behind "show more"
  const shown = ordered.filter(
    ({ wordingId }, index) => showAll || index < FIRST_SHOWN || wordingId === location.wording
  );
  const close = (): void => go({ show: location.show });
  const goUp = (): void =>
    location.argument
      ? go({ show: location.show, paragraph: paragraphId, wording: location.wording })
      : close();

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
        className={styles.line}
        aria-expanded={isOpen}
        onClick={() => (isOpen ? close() : go({ show: location.show, paragraph: paragraphId }))}
      >
        <span>
          {t('researchMode.wordings')} ({wordings.length})
        </span>
        <span className={styles.status}>
          {replacementOf(view, paragraphId)?.isEligible && (
            <span className={`${styles.badge} ${styles['badge--strong']}`}>{t('researchMode.eligible')}</span>
          )}
          <WordingStatus wording={current} />
        </span>
      </button>

      {isOpen && status === 'failed' && <p role="status" className={styles.help}>{t('researchMode.statusUnavailable')}</p>}
      {isOpen &&
        (location.argument ? (
          <FocusedArgument key={location.argument} argumentId={location.argument} />
        ) : (
          <>
            {wordings.length > 2 && (
              <div className={styles.actions} role="group" aria-label={t('researchMode.sort')}>
                {(['score', 'newest'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={styles.choiceButton}
                    aria-pressed={sort === value}
                    onClick={() => setSort(value)}
                  >
                    {t(value === 'score' ? 'researchMode.combinedScore' : 'Newest')}
                  </button>
                ))}
              </div>
            )}
            <ul className={styles.wordingList}>
              {shown.map((wording) => (
                <WordingCard
                  key={wording.wordingId}
                  wording={wording}
                  current={current}
                  siblings={wordings}
                  isOpen={location.wording === wording.wordingId}
                  onImprove={setComposing}
                />
              ))}
            </ul>
            {shown.length < ordered.length && (
              <Button size="small" variant="ghost" onClick={() => setShowAll(true)}>
                {t('researchMode.showMore').replace('{n}', String(ordered.length - shown.length))}
              </Button>
            )}
            {composing ? (
              <WordingComposer
                key={composing.wordingId}
                base={composing}
                onClose={(newWordingId) => {
                  setComposing(null);
                  if (newWordingId) {
                    go({ show: location.show, paragraph: paragraphId, wording: newWordingId });
                  }
                }}
              />
            ) : (
              view.canPropose &&
              (view.writeBlock === null || view.writeBlock === 'signIn') && (
                <Button size="small" onClick={() => mayAct() && setComposing(current)}>
                  {t('researchMode.proposeWording')}
                </Button>
              )
            )}
            <ReplacementStatus paragraphId={paragraphId} />
            <EarlierWordings paragraphId={paragraphId} />
            <ResearchNotes paragraphId={paragraphId} />
          </>
        ))}
    </section>
  );
}
