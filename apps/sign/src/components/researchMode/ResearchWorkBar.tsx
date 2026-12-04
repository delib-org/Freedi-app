'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { ResearchLink } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { Draft, matchesFilter, nextWaiting, orphanDrafts, questionsForMe, SHOW_FILTERS, ShowFilter, waitingForMe, withoutConsequences } from '@/lib/researchMode/view';
import SuggestDocumentKey from './documents/SuggestDocumentKey';
import FollowingChoice from './FollowingChoice';
import HowItWorks from './HowItWorks';
import Icon, { IconName } from './Icon';
import IconButton from './IconButton';
import { useResearchMode } from './ResearchModeProvider';
import ProcessNotes from './ProcessNotes';
import Slide, { isMotionWelcome, SLIDE_MS } from './Slide';
import { hint } from './hint';
import styles from './ResearchMode.module.scss';

/** After the place has its full height. */
const AFTER_OPENING_MS = SLIDE_MS + 100;

const FILTER_ICON: Record<ShowFilter, IconName> = {
  all: 'list',
  waiting: 'hourglass',
  flagged: 'flag',
  near: 'target',
  mine: 'person',
};

/** What needs the reader, over the whole document. */
export default function ResearchWorkBar() {
  const { t } = useTranslation();
  const { view, status, location, isLost, go, mayAct, keepDraft, drafts, wantPlace } = useResearchMode();

  const [isProcessOpen, setIsProcessOpen] = useState(false);
  const [passed, setPassed] = useState<string[]>([]);

  const showDrafts = (unposted: Draft[]): React.ReactNode =>
    unposted.map(({ text }) => (
      <label key={text} className={styles.composer}>
        {t('researchMode.draftNotPosted')}
        <textarea readOnly dir="auto" rows={3} value={text} />
      </label>
    ));

  if (status === 'off') {
    return (
      <div className={styles.bar} role="status">
        <p>{t('researchMode.turnedOff')}</p>
        <Button onClick={() => window.location.reload()}>{t('Refresh')}</Button>
        {showDrafts([...drafts().values()])}
      </div>
    );
  }
  if (!view) return null;

  const paragraphIds = [
    ...view.documentQuestions.map(({ itemId }) => itemId),
    ...view.wordings.filter(({ isCurrent }) => isCurrent).map(({ paragraphId }) => paragraphId),
  ];
  const waiting = waitingForMe(view);
  const orphans = orphanDrafts(view, drafts());
  const forgetOrphans = (): void => {
    for (const [key, draft] of [...drafts()]) if (orphans.includes(draft)) keepDraft(key, null);
    go(location);
  };
  const asked = view.writeBlock === null ? questionsForMe(view) : [];
  const nextAsked = asked[(asked.findIndex(({ questionId }) => questionId === location.question) + 1) % Math.max(1, asked.length)];
  const canExamine = view.writeBlock === null;
  const bare = canExamine && waiting.length === 0 ? withoutConsequences(view).filter(({ wordingId }) => !passed.includes(wordingId)) : [];
  const leadOn = (): void => {
    const [next] = bare;
    if (!mayAct()) return;
    setPassed([...passed, next.wordingId]);
    go({ show: location.show, paragraph: next.paragraphId, wording: next.wordingId });
    wantPlace({ wordingId: next.wordingId, place: 'future', isAdding: false });
    window.setTimeout(() => {
      const add = document.getElementById(`add-${ResearchLink.consequence}-${next.wordingId}`);
      add?.focus({ preventScroll: true });
      add?.scrollIntoView?.({ block: 'center', behavior: isMotionWelcome() ? 'smooth' : 'auto' });
    }, AFTER_OPENING_MS);
  };
  const show = location.show ?? 'all';
  const filters = SHOW_FILTERS.filter((filter) => canExamine || ['all', 'flagged', 'near'].includes(filter));
  const countOf = (filter: ShowFilter): number =>
    paragraphIds.filter((id) => matchesFilter(view, id, filter)).length;

  return (
    <div className={styles.bar} role="region" aria-label={t('researchMode.title')}>
      {isLost && <p role="status">{t('researchMode.noLongerAvailable')}</p>}
      {orphans.length > 0 && (
        <>
          {showDrafts(orphans)}
          <button type="button" className={styles.linkButton} onClick={forgetOrphans}>
            {t('Cancel')}
          </button>
        </>
      )}
      <div className={styles.barRow}>
        <h2 className={styles.barTitle}>
          <Icon name="flask" /> {t('researchMode.title')}
        </h2>
        <HowItWorks />
        <SuggestDocumentKey />
        {(view.processNotes.length > 0 || canExamine || view.writeBlock === 'signIn') && (
          <button
            type="button"
            className={clsx(styles.add, styles.processKey)}
            aria-expanded={isProcessOpen}
            {...hint(t('researchMode.process'), t('researchMode.hint.process'))}
            onClick={() => setIsProcessOpen(!isProcessOpen)}
          >
            <Icon name="note" /> {t('researchMode.process')}
            {view.processNotes.length > 0 && <span className={styles.count}>{view.processNotes.length}</span>}
          </button>
        )}
        <FollowingChoice />
      </div>
      <Slide isOpen={isProcessOpen}>{isProcessOpen && <ProcessNotes onClose={() => setIsProcessOpen(false)} />}</Slide>
      <div className={styles.barRow}>
        {canExamine && waiting.length > 0 && (
          <Button
            onClick={() => go({ show: location.show, ...(nextWaiting(view, location) ?? waiting[0]).location })}
          >
            {t('researchMode.nextWaiting').replace('{n}', String(waiting.length))}
          </Button>
        )}
        {bare.length > 0 && (
          <Button {...hint(t('researchMode.lead.next'), t('researchMode.hint.leadNext'))} onClick={leadOn}>
            {t('researchMode.lead.next')}
          </Button>
        )}
        {canExamine && waiting.length === 0 && bare.length === 0 && (
          <span className={styles.ready} data-hint-tap="" {...hint(t('researchMode.nothingWaits'))}>
            <Icon name="check" />
            <span className={styles.visuallyHidden}>{t('researchMode.nothingWaits')}</span>
          </span>
        )}
        {nextAsked && (
          <IconButton
            icon="hand"
            className={styles.questionKey}
            label={t('researchMode.questionsForMe').replace('{n}', String(asked.length))}
            count={asked.length}
            onClick={() => go({ show: location.show, question: nextAsked.questionId })}
          />
        )}
        {view.writeBlock === 'signIn' && <Button onClick={() => mayAct()}>{t('researchMode.signIn')}</Button>}
        <span className={styles.spacer} />
        <div className={clsx(styles.filters, styles.segments)} role="group" aria-label={t('researchMode.filter')}>
          {filters.map((filter) => (
            <IconButton
              key={filter}
              icon={FILTER_ICON[filter]}
              label={t(`researchMode.show.${filter}`)}
              more={t('researchMode.hint.filter').replace('{n}', String(countOf(filter)))}
              count={countOf(filter)}
              aria-pressed={show === filter}
              onClick={() => go({ show: filter })}
            />
          ))}
        </div>
      </div>
      <p className={clsx(styles.howToStart, styles['howToStart--point'])}>{t('researchMode.startPoint')}</p>
      <p className={clsx(styles.howToStart, styles['howToStart--tap'])}>{t('researchMode.startTap')}</p>
      {view.writeBlock === 'readOnly' && <p className={styles.help}>{t('researchMode.readOnlyHelp')}</p>}
      {show !== 'all' && (
        <p role="status" className={styles.help}>
          <strong>{t(`researchMode.show.${show}`)}</strong> {countOf(show) === 0 && t('researchMode.noMatch')}{' '}
          <button type="button" className={styles.linkButton} onClick={() => go({})}>
            {t('researchMode.showAllParagraphs')}
          </button>
        </p>
      )}
    </div>
  );
}
