'use client';

import { useEffect } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { ancestorsOf, findArgument, isAnswer, nextWaiting, shortText } from '@/lib/researchMode/view';
import { useAuthorName } from './AuthorName';
import ArgumentItem from './ArgumentItem';
import Icon from './Icon';
import IconButton from './IconButton';
import { useResearchMode } from './ResearchModeProvider';
import { hint } from './hint';
import styles from './ResearchMode.module.scss';

/** One argument with its parent in sight; replaces the list in the same place. */
export default function FocusedArgument({ argumentId }: { argumentId: string }) {
  const { t } = useTranslation();
  const authorName = useAuthorName();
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
      : isAnswer(view, wording)
        ? 'researchMode.proposedAnswer'
        : 'researchMode.proposedWording';
  const path = ancestorsOf(wording, argument);
  const parent = path[path.length - 1];
  const about =
    parent && !parent.isDeleted ? `${t('researchMode.email.replyTo')} (${authorName(parent)})` : t('researchMode.email.replyTo');
  const next = nextWaiting(view, location);
  const { inPart } = wording;
  const base = { show: location.show, paragraph: wording.paragraphId };

  return (
    <div className={styles.focus}>
      <nav className={styles.trail} aria-label={t('researchMode.path')}>
        <IconButton icon="back" className={styles.mirrored} label={t('researchMode.backToArguments')} onClick={() => go(inPart ? { ...base, wording: wording.wordingId, part: inPart.partId } : { ...base, wording: wording.wordingId })} />
        {path.map((each) => (
          <button
            key={each.argumentId}
            type="button"
            className={clsx(styles.step, styles[`step--${each.counted}`])}
            aria-label={`${t(each.counted === 'critique' ? 'Critique' : 'Strengthen')}: ${each.isDeleted ? '…' : shortText(each.text)}`}
            {...hint(t(each.counted === 'critique' ? 'Critique' : 'Strengthen'), each.isDeleted ? '…' : shortText(each.text))}
            onClick={() => go({ ...base, wording: wording.wordingId, argument: each.argumentId })}
          >
            <Icon name={each.counted === 'critique' ? 'minus' : 'plus'} />
          </button>
        ))}
      </nav>
      <blockquote className={styles.parent} dir="auto">
        <span className={styles.visuallyHidden}>{parent ? about : `${t('researchMode.about')}: ${t(title)}`}: </span>
        {parent ? parent.text || t('researchMode.deletedArgument') : isParagraphText && !inPart ? shortText(wording.text) : wording.text}
      </blockquote>
      <ul className={styles.plain}>
        <ArgumentItem key={argumentId} wording={wording} argument={argument} level={0} isFocused />
      </ul>
      {next && view.writeBlock === null && (
        <Button
          variant={argument.myVote === null && !argument.isMine ? 'secondary' : 'primary'}
          className={argument.myVote === null && !argument.isMine ? styles.key : undefined}
          onClick={() => go({ show: location.show, ...next.location })}>
          {t('researchMode.next')}
        </Button>
      )}
    </div>
  );
}
