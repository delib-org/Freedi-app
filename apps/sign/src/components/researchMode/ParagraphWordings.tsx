'use client';

import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import ParagraphSkeleton from '@/components/document/ParagraphSkeleton';
import { orderWordings, wordingsOf } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import FocusedArgument from './FocusedArgument';
import EarlierWordings from './EarlierWordings';
import Icon from './Icon';
import ReplacementStatus, { ReplacementSummary } from './ReplacementStatus';
import ResearchNotes from './ResearchNotes';
import { useResearchMode } from './ResearchModeProvider';
import Slide, { isMotionWelcome, SLIDE_MS } from './Slide';
import { useCloseOutside } from './useCloseOutside';
import { useSeenOrder } from './useSeenOrder';
import WordingCard from './WordingCard';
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
  const { view, status, location, go, refresh } = useResearchMode();
  const [sort, setSort] = useState<'score' | 'newest'>('score');
  const [showAll, setShowAll] = useState(false);
  const [composing, setComposing] = useState<WordingView | null>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);
  const isOpen = location.paragraph === paragraphId;
  const wordings = view ? wordingsOf(view, paragraphId) : [];
  const current = wordings.find((wording) => wording.isCurrent);
  const ordered = useSeenOrder(
    isOpen ? `open-${sort}` : 'closed',
    orderWordings(wordings, sort),
    ({ wordingId }) => wordingId
  );

  const close = (): void => go({ show: location.show });
  useCloseOutside(sectionRef, isOpen, location, close);

  useEffect(() => {
    // Closed, also by Back; but never taken from whatever the reader moved to
    const isFree = document.activeElement === document.body && location.paragraph === undefined;
    if (wasOpen.current && !isOpen && isFree) openerRef.current?.focus({ preventScroll: true });
    wasOpen.current = isOpen;
  }, [isOpen, location.paragraph]);

  useEffect(() => {
    if (!isOpen || location.argument || location.part || location.question) return;
    const id = location.wording ? `wording-${location.wording}` : `wordings-${paragraphId}`;
    const target = document.getElementById(id);
    const isSmooth = isMotionWelcome();
    // Once it has its full height
    const timer = window.setTimeout(
      () => target?.scrollIntoView?.({ block: 'nearest', behavior: isSmooth ? 'smooth' : 'auto' }),
      isSmooth ? SLIDE_MS : 0
    );
    if (location.wording && document.activeElement === document.body) target?.focus({ preventScroll: true });

    return () => window.clearTimeout(timer);
  }, [isOpen, location.wording, location.argument, location.part, location.question, paragraphId]);

  if (status === 'loading' && !view) {
    return (
      <div role="status">
        <span className="visually-hidden">{t('Loading...')}</span>
        <ParagraphSkeleton variant="row" />
      </div>
    );
  }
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

  const [currentFirst, ...proposals] = ordered;
  // The wording a link points at is never behind "show more"
  const shown = proposals.filter(
    ({ wordingId }, index) => showAll || index < FIRST_SHOWN || wordingId === location.wording
  );
  const goUp = (): void =>
    location.argument
      ? go({ show: location.show, paragraph: paragraphId, wording: location.wording })
      : close();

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
  const card = (wording: WordingView, withOpener?: React.ReactNode): React.ReactNode => (
    <WordingCard
      key={wording.wordingId}
      wording={wording}
      current={current}
      siblings={wordings}
      isOpen={location.wording === wording.wordingId}
      onImprove={(base) => {
        setComposing(base);
        if (!isOpen) go({ show: location.show, paragraph: paragraphId });
      }}
      textAbove={textAbove}
      opener={withOpener}
      isBrief={withOpener !== undefined && !isOpen}
      composer={!wording.isCurrent && composing?.wordingId === wording.wordingId ? composer : undefined}
    />
  );

  const isInsideWording = location.wording !== undefined;
  const isCurrentOpen = location.wording === current.wordingId;
  const isListOpen = isOpen && !isCurrentOpen;

  const opener = (
    <button
      ref={openerRef}
      type="button"
      className={styles.opener}
      aria-expanded={isListOpen}
      onClick={() => (isListOpen ? close() : go({ show: location.show, paragraph: paragraphId }))}
    >
      <Icon name="layers" />
      <span className={styles.roomy}>{t('researchMode.proposedWordings')}</span>
      <strong>{proposals.length}</strong>
      <ReplacementSummary paragraphId={paragraphId} />
      <Icon name="chevron" className={styles.chevron} />
    </button>
  );

  return (
    <section
      ref={sectionRef}
      id={`wordings-${paragraphId}`}
      className={styles.section}
      aria-label={t('researchMode.wordings')}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && isOpen) goUp();
      }}
    >
      {isOpen && location.argument ? (
        <div className={styles.panel}>
          <FocusedArgument key={location.argument} argumentId={location.argument} />
        </div>
      ) : (
        <ul className={styles.plain}>{card(currentFirst, opener)}</ul>
      )}
      <Slide isOpen={composing?.isCurrent === true}>
        <div className={styles.panel}>{composer}</div>
      </Slide>
      {isOpen && status === 'failed' && <p role="status" className={styles.help}>{t('researchMode.statusUnavailable')}</p>}
      <Slide isOpen={isListOpen && !location.argument} isReplaced={isOpen}>
        <div className={clsx(styles.inside, styles.panel)}>
          {!isInsideWording && <ReplacementStatus paragraphId={paragraphId} />}
          {proposals.length > 1 && !isInsideWording && (
            <span className={styles.field}>
            <select
              className={styles.select}
              aria-label={t('researchMode.sort')}
              value={sort}
              onChange={(event) => setSort(event.target.value === 'newest' ? 'newest' : 'score')}
            >
              <option value="score">{t('researchMode.sortLeading')}</option>
              <option value="newest">{t('Newest')}</option>
            </select>
            <Icon name="chevron" className={styles.fieldArrow} />
            </span>
          )}
          <ul className={styles.plain}>
            {shown.filter(({ wordingId }) => !isInsideWording || wordingId === location.wording).map((wording) => card(wording))}
          </ul>
          {isInsideWording ? (
            <button type="button" className={styles.add} onClick={() => go({ show: location.show, paragraph: paragraphId })}>
              <Icon name="layers" /> {t('researchMode.proposedWordings')} ({proposals.length})
            </button>
          ) : (
            shown.length < proposals.length && (
              <Button variant="ghost" className={styles.key} onClick={() => setShowAll(true)}>
                {t('researchMode.showMore').replace('{n}', String(proposals.length - shown.length))}
              </Button>
            )
          )}
          {proposals.length === 0 && !composing && <p className={styles.help}>{t('researchMode.block.noProposal')}</p>}
          <EarlierWordings paragraphId={paragraphId} />
          <ResearchNotes paragraphId={paragraphId} />
        </div>
      </Slide>
    </section>
  );
}
