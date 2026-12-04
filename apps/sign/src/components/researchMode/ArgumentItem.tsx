'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { argumentVerdict, childrenOf, countedWith, isInert, isWaiting, waitsForMe, webLink } from '@/lib/researchMode/view';
import type { ArgumentView, WordingView } from '@/lib/researchMode/viewTypes';
import ArgumentComposer from './ArgumentComposer';
import ArgumentList from './ArgumentList';
import { useAuthorName } from './AuthorName';
import ExamineControls, { Tally } from './ExamineControls';
import Icon from './Icon';
import IconButton from './IconButton';
import { useResearchMode } from './ResearchModeProvider';
import Slide from './Slide';
import SentenceMenu from './SentenceMenu';
import { hint } from './hint';
import styles from './ResearchMode.module.scss';

const VERDICT_ICON = { stands: 'shieldCheck', falls: 'shieldCross', undecided: 'shieldEven' } as const;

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
  const together = isDeleted ? [] : countedWith(wording, argument);
  const togetherLabel = t('researchMode.countedTogether').replace('{n}', String(together.length));
  const isSeparated = (argument.validity?.separatedFrom ?? []).length > 0;
  const canRegroup = canWrite && isLive && view?.isAdmin === true;
  const regroup = (method: 'POST' | 'DELETE'): void => {
    void write(`/api/research/arguments/${argumentId}/separation`, method);
  };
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

  const relation = t(`researchMode.relation.${counted}.${argument.parentId === wording.wordingId ? 'wording' : 'argument'}`);
  const isDeep = childLevel >= LEVELS_SHOWN && !isFocused;
  const openBranch = (): void => {
    if (isDeep) go({ ...location, wording: wording.wordingId, argument: argumentId });
    else setIsOpen(!isOpen);
  };
  const branch = t('researchMode.answers').replace('{n}', String(below.length));
  const waitingNote = waitingBelow > 0 ? ` · ${t('researchMode.waiting')}: ${waitingBelow}` : '';

  return (
    <li
      id={`argument-${argumentId}`}
      data-sentence=""
      tabIndex={-1}
      className={clsx(styles.argument, styles[`argument--${counted}`], isFocused && styles['argument--focused'])}
    >
      {isDeleted ? (
        <p className={styles.help}>{t('researchMode.deletedArgument')}</p>
      ) : (
        <>
          <span className={styles.sign} role="img" aria-label={relation} data-hint-tap="" {...hint(relation)}>
            <Icon name={counted === 'critique' ? 'minus' : 'plus'} />
          </span>
          <span className={styles.meta}>
            <span className={styles.name} dir="auto">{authorName(argument)}</span>
            {isWaiting(wording, argument) && (
              <span
                className={clsx(styles.pending, waitsForMe(wording, argument) && styles['pending--mine'])}
                role="img"
                aria-label={t('researchMode.waiting')}
                data-hint-tap=""
                {...hint(t('researchMode.waiting'), t('researchMode.hint.waiting'))}
              >
                <Icon name="hourglass" />
              </span>
            )}
            {together.length > 0 && (
              <span
                className={styles.verdict}
                role="img"
                aria-label={togetherLabel}
                data-hint-tap=""
                {...hint(togetherLabel, `${t('researchMode.hint.countedTogether')} ${together.map(({ text }) => `“${text}”`).join(' ')}`)}
              >
                <Icon name="layers" />
              </span>
            )}
            {verdict && (
              <span
                className={clsx(styles.verdict, styles[`verdict--${verdict}`])}
                role="img"
                aria-label={t(`researchMode.verdict.${verdict}`)}
                data-hint-tap=""
                {...hint(t(`researchMode.verdict.${verdict}`), t('researchMode.hint.verdict'))}
              >
                <Icon name={VERDICT_ICON[verdict]} />
              </span>
            )}
            {argument.isScoring && <span role="status" className={styles.help}>{t('researchMode.scoring')}</span>}
          </span>
          <p className={styles.argumentText} dir="auto">{argument.text}</p>
          {counted !== chosen && (
            <p className={styles.help}>
              {t('researchMode.polarityCorrected')
                .replace('{counted}', polarityName)
                .replace('{chosen}', t(chosen === 'critique' ? 'Critique' : 'Strengthen'))}
            </p>
          )}
          <SentenceMenu>
            {isLive ? <ExamineControls argument={argument} isFocused={isFocused} /> : <Tally argument={argument} />}
            {canAnswer && (
              <IconButton icon="chatPlus" label={t('researchMode.addArgumentOnThis')} onClick={() => mayAct() && setMode('answer')} />
            )}
            {below.length > 0 && (
              <IconButton
                icon="chat"
                label={branch + waitingNote}
                tone={waitingBelow > 0 ? 'alert' : undefined}
                count={below.length}
                aria-expanded={isDeep ? undefined : isOpen}
                onClick={openBranch}
              />
            )}
            {link && (
              <a className={styles.outside} href={link.href} target="_blank" rel="noopener noreferrer nofollow" {...hint(t('researchMode.source'), link.host)}>
                <Icon name="link" />
                <span className={styles.visuallyHidden}>{t('researchMode.source')}: </span>
                <bdi className={styles.host} dir="ltr">{link.host}</bdi>
              </a>
            )}
            <span className={styles.spacer} />
            {canRegroup && together.length > 0 && (
              <IconButton icon="branch" label={t('researchMode.countSeparately')} more={t('researchMode.hint.countSeparately')} onClick={() => regroup('POST')} />
            )}
            {canRegroup && isSeparated && (
              <IconButton icon="layers" label={t('researchMode.countTogetherAgain')} onClick={() => regroup('DELETE')} />
            )}
            {canChange && <IconButton icon="pencil" label={t('Edit')} onClick={() => setMode('edit')} />}
            {canDelete && mode !== 'confirmDelete' && (
              <IconButton icon="trash" label={t('Delete')} onClick={() => setMode('confirmDelete')} />
            )}
          </SentenceMenu>
          {mode === 'confirmDelete' && (
            <div className={styles.group}>
              <Button size="small" autoFocus onClick={remove}>{t('researchMode.confirmDelete')}</Button>
              <Button size="small" variant="ghost" className={styles.key} onClick={() => setMode(null)}>{t('Cancel')}</Button>
            </div>
          )}
        </>
      )}
      {isDeleted && below.length > 0 && (
        <IconButton icon="chat" label={branch + waitingNote} count={below.length} aria-expanded={isDeep ? undefined : isOpen} onClick={openBranch} />
      )}

      <Slide isOpen={mode === 'answer'}>
        <ArgumentComposer
          parentId={argumentId}
          parentText={argument.text}
          onClose={() => {
            setMode(null);
            setIsOpen(true);
          }}
        />
      </Slide>
      {mode === 'edit' && (
        <ArgumentComposer
          parentId={argument.parentId}
          parentText={wording.arguments.find((each) => each.argumentId === argument.parentId)?.text ?? wording.text}
          editing={argument}
          onClose={() => setMode(null)}
        />
      )}

      <Slide isOpen={below.length > 0 && isOpen && !isDeep}>
        <ArgumentList wording={wording} parentId={argumentId} level={isFocused ? 1 : childLevel} />
      </Slide>
    </li>
  );
}
