'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import { argumentVerdict, childrenOf, isInert, isWaiting, waitsForMe, webLink } from '@/lib/researchMode/view';
import type { ArgumentView, WordingView } from '@/lib/researchMode/viewTypes';
import ArgumentComposer from './ArgumentComposer';
import ArgumentList from './ArgumentList';
import { useAuthorName } from './AuthorName';
import ExamineControls from './ExamineControls';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

/** Deeper branches open on their own, so a phone never runs out of width. */
const LEVELS_SHOWN = 2;

interface ArgumentItemProps {
  wording: WordingView;
  argument: ArgumentView;
  level: number;
  /** The one the reader opened: its answers are open. */
  isFocused?: boolean;
}

function descendantsOf(wording: WordingView, argument: ArgumentView): ArgumentView[] {
  return childrenOf(wording, argument.argumentId).flatMap((child) => [child, ...descendantsOf(wording, child)]);
}

export default function ArgumentItem({ wording, argument, level, isFocused = false }: ArgumentItemProps) {
  const { t } = useTranslation();
  const authorName = useAuthorName();
  const { view, location, go, write, mayAct } = useResearchMode();
  const [isOpen, setIsOpen] = useState(isFocused);
  const [mode, setMode] = useState<'answer' | 'edit' | 'confirmDelete' | null>(null);
  const { argumentId, counted, chosen, isDeleted } = argument;
  const below = descendantsOf(wording, argument);
  const waitingBelow = below.filter((each) => isWaiting(wording, each)).length;
  const isTested =
    argument.endorsements + argument.rejections > 0 || childrenOf(wording, argumentId).some((each) => !each.isDeleted);
  // Under a deleted argument: readable, and an admin may remove it
  const isLive = wording.replacedAt === null && !isInert(wording, argument);
  const canWrite = view?.writeBlock === null;
  const canAnswer = isLive && (canWrite || view?.writeBlock === 'signIn');
  const canChange = canWrite && isLive && argument.isMine && !isTested;
  const canDelete = canWrite && (canChange || view?.isAdmin === true);
  const verdict = argumentVerdict(wording, argument);
  const link = webLink(argument.sourceUrl);
  const childLevel = level + 1;
  const polarityName = t(counted === 'critique' ? 'Critique' : 'Strengthen');

  const remove = async (): Promise<void> => {
    const { ok } = await write(`/api/research/arguments/${argumentId}`, 'DELETE');
    if (!ok) return;
    requestAnimationFrame(() =>
      (
        document.getElementById(`argument-${argument.parentId}`) ??
        document.getElementById(`wording-${wording.wordingId}`)
      )?.focus()
    );
  };

  const branch = t('researchMode.answers').replace('{n}', String(below.length));
  const waitingNote = waitingBelow > 0 ? ` · ${t('researchMode.waiting')}: ${waitingBelow}` : '';

  return (
    <li
      id={`argument-${argumentId}`}
      tabIndex={-1}
      className={clsx(styles.argument, styles[`argument--${counted}`], isFocused && styles['argument--focused'])}
    >
      {isDeleted ? (
        <p className={styles.help}>{t('researchMode.deletedArgument')}</p>
      ) : (
        <>
          <p className={styles.argumentMeta}>
            <strong>
              <span aria-hidden="true">{counted === 'critique' ? '− ' : '+ '}</span>
              {t(`researchMode.relation.${counted}.${argument.parentId === wording.wordingId ? 'wording' : 'argument'}`)}
            </strong>
            <span dir="auto">{authorName(argument)}</span>
            {isWaiting(wording, argument) && (
              <span className={clsx(styles.badge, waitsForMe(wording, argument) && styles['badge--strong'])}>
                {t('researchMode.waiting')}
              </span>
            )}
            {argument.isScoring && <span role="status">{t('researchMode.scoring')}</span>}
          </p>
          <p className={styles.text} dir="auto">{argument.text}</p>
          {link && (
            <a
              className={styles.link}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer nofollow"
            >
              {t('researchMode.source')}: <bdi dir="ltr">{link.host}</bdi>
            </a>
          )}
          {counted !== chosen && (
            <p className={styles.help}>
              {t('researchMode.polarityCorrected')
                .replace('{counted}', polarityName)
                .replace('{chosen}', t(chosen === 'critique' ? 'Critique' : 'Strengthen'))}
            </p>
          )}
          {argument.endorsements + argument.rejections + (verdict ? 1 : 0) > 0 && (
            <p className={styles.help}>
              {verdict && <strong>{t(`researchMode.verdict.${verdict}`)} · </strong>}
              {t('researchMode.endorse')}: {argument.endorsements} · {t('researchMode.reject')}: {argument.rejections}
            </p>
          )}
          {isLive && <ExamineControls argument={argument} isFocused={isFocused} />}
          <div className={styles.actions}>
            {canAnswer && (
              <button type="button" className={styles.linkButton} onClick={() => mayAct() && setMode('answer')}>
                {t('researchMode.addArgumentOnThis')}
              </button>
            )}
            {canChange && (
              <button type="button" className={styles.linkButton} onClick={() => setMode('edit')}>
                {t('Edit')}
              </button>
            )}
            {canDelete && mode !== 'confirmDelete' && (
              <button type="button" className={styles.linkButton} onClick={() => setMode('confirmDelete')}>
                {t('Delete')}
              </button>
            )}
            {mode === 'confirmDelete' && (
              <>
                <button
                  type="button"
                  className={styles.linkButton}
                  autoFocus
                  onClick={remove}
                >
                  {t('researchMode.confirmDelete')}
                </button>
                <button type="button" className={styles.linkButton} onClick={() => setMode(null)}>
                  {t('Cancel')}
                </button>
              </>
            )}
          </div>
        </>
      )}

      {mode === 'answer' && (
        <ArgumentComposer
          parentId={argumentId}
          parentText={argument.text}
          onClose={() => {
            setMode(null);
            setIsOpen(true);
          }}
        />
      )}
      {mode === 'edit' && (
        <ArgumentComposer
          parentId={argument.parentId}
          parentText={wording.arguments.find((each) => each.argumentId === argument.parentId)?.text ?? wording.text}
          editing={argument}
          onClose={() => setMode(null)}
        />
      )}

      {below.length > 0 &&
        (childLevel >= LEVELS_SHOWN && !isFocused ? (
          <button
            type="button"
            className={styles.disclosure}
            onClick={() => go({ ...location, wording: wording.wordingId, argument: argumentId })}
          >
            {t('researchMode.continueBranch').replace('{n}', String(below.length))}
            {waitingNote}
          </button>
        ) : (
          <>
            <button
              type="button"
              className={styles.disclosure}
              aria-expanded={isOpen}
              onClick={() => setIsOpen(!isOpen)}
            >
              {branch}
              {waitingNote}
            </button>
            {isOpen && <ArgumentList wording={wording} parentId={argumentId} level={isFocused ? 1 : childLevel} />}
          </>
        ))}
    </li>
  );
}
