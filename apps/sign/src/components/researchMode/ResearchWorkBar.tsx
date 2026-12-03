'use client';

import { useId } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { Draft, matchesFilter, orphanDrafts, SHOW_FILTERS, ShowFilter, waitingForMe } from '@/lib/researchMode/view';
import FollowingChoice from './FollowingChoice';
import HowItWorks from './HowItWorks';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

/** What needs the reader, over the whole document. */
export default function ResearchWorkBar() {
  const { t } = useTranslation();
  const { view, status, location, isLost, go, mayAct, keepDraft, drafts } = useResearchMode();
  const filterId = useId();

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

  const paragraphIds = view.wordings.filter(({ isCurrent }) => isCurrent).map(({ paragraphId }) => paragraphId);
  const waiting = waitingForMe(view);
  const orphans = orphanDrafts(view, drafts());
  const forgetOrphans = (): void => {
    for (const [key, draft] of [...drafts()]) if (orphans.includes(draft)) keepDraft(key, null);
    go(location);
  };
  const canExamine = view.writeBlock === null;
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
      <h2 className={styles.barTitle}>{t('researchMode.title')}</h2>
      <HowItWorks />
      {canExamine &&
        (waiting.length > 0 ? (
          <Button onClick={() => go({ show: location.show, argument: waiting[0].argumentId })}>
            {t('researchMode.nextWaiting').replace('{n}', String(waiting.length))}
          </Button>
        ) : (
          <p className={styles.help}>{t('researchMode.nothingWaits')}</p>
        ))}
      {view.writeBlock === 'signIn' && (
        <Button onClick={() => mayAct()}>{t('researchMode.signIn')}</Button>
      )}
      {view.writeBlock === 'readOnly' && <p className={styles.help}>{t('researchMode.readOnlyHelp')}</p>}
      <div className={styles.barChoices}>
        <div className={styles.field}>
          <label htmlFor={filterId}>{t('researchMode.filter')}</label>
          <select
            id={filterId}
            className={styles.select}
            value={show}
            onChange={(event) => go({ show: filters.find((filter) => filter === event.target.value) })}
          >
            {filters.map((filter) => (
              <option key={filter} value={filter}>
                {t(`researchMode.show.${filter}`)} ({countOf(filter)})
              </option>
            ))}
          </select>
        </div>
        <FollowingChoice />
      </div>
      {show !== 'all' && (
        <p role="status" className={styles.help}>
          {countOf(show) === 0 && t('researchMode.noMatch')}{' '}
          <button type="button" className={styles.linkButton} onClick={() => go({})}>
            {t('researchMode.showAllParagraphs')}
          </button>
        </p>
      )}
    </div>
  );
}
