'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { Draft, matchesFilter, orphanDrafts, SHOW_FILTERS, ShowFilter, waitingForMe } from '@/lib/researchMode/view';
import FollowingChoice from './FollowingChoice';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

/** What needs the reader, over the whole document. */
export default function ResearchWorkBar() {
  const { t } = useTranslation();
  const { view, status, location, isLost, go, keepDraft, drafts } = useResearchMode();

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
      {canExamine &&
        (waiting.length > 0 ? (
          <Button size="small" onClick={() => go({ show: location.show, argument: waiting[0].argumentId })}>
            {t('researchMode.nextWaiting').replace('{n}', String(waiting.length))}
          </Button>
        ) : (
          <p className={styles.help}>{t('researchMode.nothingWaits')}</p>
        ))}
      <div className={styles.actions} role="group" aria-label={t('researchMode.filter')}>
        {filters.map((filter) => (
          <button
            key={filter}
            type="button"
            className={styles.choiceButton}
            aria-pressed={show === filter}
            onClick={() => go({ show: filter })}
          >
            {t(`researchMode.show.${filter}`)} ({countOf(filter)})
          </button>
        ))}
      </div>
      <FollowingChoice />
    </div>
  );
}
