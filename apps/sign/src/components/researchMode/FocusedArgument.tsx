'use client';

import { useEffect } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { ancestorsOf, findArgument, shortText, waitingForMe } from '@/lib/researchMode/view';
import ArgumentItem from './ArgumentItem';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

/** One argument with its parent in sight; replaces the list in the same place. */
export default function FocusedArgument({ argumentId }: { argumentId: string }) {
  const { t } = useTranslation();
  const { view, location, go } = useResearchMode();
  const found = view ? findArgument(view, argumentId) : null;

  useEffect(() => {
    const element = document.getElementById(`argument-${argumentId}`);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView?.({ block: 'center' });
  }, [argumentId]);

  if (!view || !found) return <p className={styles.help}>{t('researchMode.noLongerAvailable')}</p>;

  const { wording, argument } = found;
  const isEarlier = wording.replacedAt !== null;
  // Paragraphs are HTML, proposals plain text
  const isParagraphText = wording.isCurrent || isEarlier;
  const title = isEarlier
    ? 'researchMode.earlierWordings'
    : wording.isCurrent
      ? 'researchMode.currentWording'
      : 'researchMode.proposedWording';
  const path = ancestorsOf(wording, argument);
  const parent = path[path.length - 1];
  const next = waitingForMe(view).find((each) => each.argumentId !== argumentId);
  const base = { show: location.show, paragraph: wording.paragraphId };

  return (
    <div className={styles.focus}>
      <nav aria-label={t('researchMode.path')}>
        <ol className={styles.path}>
          <li>
            <button type="button" className={styles.linkButton} onClick={() => go(base)}>
              {t('researchMode.wordings')}
            </button>
          </li>
          <li>
            <button
              type="button"
              className={styles.linkButton}
              onClick={() => go({ ...base, wording: wording.wordingId })}
            >
              {t(title)}
            </button>
          </li>
          {path.map((each) => (
            <li key={each.argumentId}>
              <button
                type="button"
                className={styles.linkButton}
                onClick={() => go({ ...base, wording: wording.wordingId, argument: each.argumentId })}
              >
                <span dir="auto">{each.isDeleted ? '…' : shortText(each.text)}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <blockquote className={styles.parent} dir="auto">
        {parent ? parent.text || t('researchMode.deletedArgument') : isParagraphText ? shortText(wording.text) : wording.text}
      </blockquote>
      <ul className={styles.argumentList}>
        <ArgumentItem key={argumentId} wording={wording} argument={argument} level={0} isFocused />
      </ul>
      {next && view.writeBlock === null && (
        <Button size="small" variant="secondary" onClick={() => go({ show: location.show, argument: next.argumentId })}>
          {t('researchMode.next')}
        </Button>
      )}
    </div>
  );
}
