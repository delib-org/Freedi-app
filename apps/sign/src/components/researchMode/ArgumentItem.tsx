'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { ResearchLink } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import { argumentVerdict, childrenOf, countedWith, isAnswer, isInert, isOwnCase, isWaiting, questionsOn, rootIdOf, waitsForMe, webLink } from '@/lib/researchMode/view';
import type { ArgumentView, WordingView } from '@/lib/researchMode/viewTypes';
import ArgumentComposer from './ArgumentComposer';
import ArgumentList from './ArgumentList';
import { useAuthorName } from './AuthorName';
import ClaimComposer from './ClaimComposer';
import ConfirmKeys from './ConfirmKeys';
import ExamineControls, { Tally } from './ExamineControls';
import Icon from './Icon';
import IconButton from './IconButton';
import QuestionList from './QuestionList';
import { useResearchMode } from './ResearchModeProvider';
import Slide from './Slide';
import SentenceMenu from './SentenceMenu';
import WordingComposer from './WordingComposer';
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
  const [mode, setMode] = useState<'reply' | 'ask' | 'edit' | 'confirmDelete' | 'withdraw' | 'solve' | null>(null);
  const { argumentId, counted, chosen, isDeleted } = argument;
  const below = descendantsOf(wording, argument);
  const waitingBelow = below.filter((each) => isWaiting(wording, each)).length;
  const isTested =
    argument.endorsements + argument.rejections > 0 || childrenOf(wording, argumentId).some((each) => !each.isDeleted);
  // Under a deleted argument: readable, and an admin may remove it
  const isLive = wording.replacedAt === null && !isInert(wording, argument);
  const canWrite = view?.writeBlock === null;
  const canAnswer = isLive && (canWrite || view?.writeBlock === 'signIn');
  const canWithdraw = canWrite && isLive && argument.isMine && argument.isCarried && !argument.isAnswered && !isOwnCase(wording, argument);
  const canChange = canWrite && isLive && argument.isMine && !isTested && !argument.isCarried;
  const canDelete = canWrite && (canChange || view?.isAdmin === true);
  const newerId = argument.supersededBy;
  const canAsk = canAnswer && !wording.inPart;
  const hasQuestions = questionsOn(wording, argumentId).length > 0;
  const verdict = argumentVerdict(wording, argument);
  const ofQuestion = isAnswer(view, wording);
  const isOnWording = argument.parentId === wording.wordingId && !wording.inPart;
  const canSolve = canAnswer && view?.canPropose === true && isOnWording && counted === 'critique' && verdict === 'stands' && !argument.isAnswered;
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

  const remove = async (answersMe = false): Promise<void> => {
    const { ok } = await write(`/api/research/arguments/${argumentId}`, 'DELETE', { answersMe });
    if (!ok) return;
    setMode(null);
    if (answersMe && argument.stoodBefore) return;
    requestAnimationFrame(() =>
      (
        document.getElementById(`argument-${argument.parentId}`) ??
        document.getElementById(`wording-${wording.wordingId}`)
      )?.focus()
    );
  };

  const carried = ofQuestion ? 'researchMode.carriedAnswer' : 'researchMode.carried';
  const relation = t(`researchMode.relation.${counted}.${argument.parentId === rootIdOf(wording) && !wording.inPart ? (ofQuestion ? 'answer' : 'wording') : 'argument'}`);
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
      {newerId ? (
        <>
          <p className={styles.argumentText} dir="auto">{argument.text}</p>
          <button type="button" className={styles.linkButton} onClick={() => go({ show: location.show, argument: newerId })}>
            {t('researchMode.superseded')}
          </button>
        </>
      ) : isDeleted ? (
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
                className={styles.together}
                role="img"
                aria-label={togetherLabel}
                data-hint-tap=""
                {...hint(togetherLabel, `${t('researchMode.hint.countedTogether')} ${together.map(({ text }) => `“${text}”`).join(' ')}`)}
              >
                <Icon name="join" />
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
          {argument.isCarried && (
            <p className={styles.help} data-hint-tap="" {...hint(t(carried), t('researchMode.carriedHelp'))}>
              <Icon name="history" className={styles.small} /> {t(carried)}
            </p>
          )}
          {argument.isAnswered && (
            <p className={styles.answered}>
              <Icon name="check" className={styles.small} /> {t('researchMode.answered')}
            </p>
          )}
          {counted !== chosen && (
            <p className={styles.help}>
              {t('researchMode.polarityCorrected')
                .replace('{counted}', polarityName)
                .replace('{chosen}', t(chosen === 'critique' ? 'Critique' : 'Strengthen'))}
            </p>
          )}
          <SentenceMenu>
            {isLive ? <ExamineControls argument={argument} isFocused={isFocused} isOwnCase={isOwnCase(wording, argument)} /> : <Tally argument={argument} />}
            {canAnswer && (
              <IconButton icon="chatPlus" label={t('researchMode.addArgumentOnThis')} onClick={() => mayAct() && setMode('reply')} />
            )}
            {canAsk && <IconButton icon="hand" className={styles.questionKey} label={t('researchMode.ask')} more={t('researchMode.hint.ask')} onClick={() => mayAct() && setMode('ask')} />}
            {canWithdraw && mode !== 'withdraw' && (
              <button type="button" className={styles.chip} onClick={() => setMode('withdraw')}>{t('researchMode.answersMe')}</button>
            )}
            {canSolve && mode !== 'solve' && (
              <button type="button" className={styles.chip} onClick={() => mayAct() && setMode('solve')}>{t('researchMode.solve')}</button>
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
              <IconButton icon="split" label={t('researchMode.countSeparately')} more={t('researchMode.hint.countSeparately')} onClick={() => regroup('POST')} />
            )}
            {canRegroup && isSeparated && (
              <IconButton icon="join" label={t('researchMode.countTogetherAgain')} onClick={() => regroup('DELETE')} />
            )}
            {canChange && <IconButton icon="pencil" label={t('Edit')} onClick={() => setMode('edit')} />}
            {canDelete && mode !== 'confirmDelete' && (
              <IconButton icon="trash" label={t('Delete')} onClick={() => setMode('confirmDelete')} />
            )}
          </SentenceMenu>
          {mode === 'confirmDelete' && (
            <ConfirmKeys yes={t('researchMode.confirmDelete')} onYes={() => void remove()} onCancel={() => setMode(null)} />
          )}
          {mode === 'withdraw' && (
            <ConfirmKeys
              help={t(argument.stoodBefore ? 'researchMode.answersMeStood' : 'researchMode.answersMeGone')}
              yes={t('researchMode.answersMeYes')}
              onYes={() => void remove(true)}
              onCancel={() => setMode(null)}
            />
          )}
        </>
      )}
      {isDeleted && below.length > 0 && (
        <IconButton icon="chat" label={branch + waitingNote} count={below.length} aria-expanded={isDeep ? undefined : isOpen} onClick={openBranch} />
      )}

      <Slide isOpen={mode === 'solve'}>
        {mode === 'solve' && (
          <WordingComposer
            base={wording}
            critique={argument.text}
            onClose={(newWordingId) => {
              setMode(null);
              if (newWordingId) go({ show: location.show, wording: newWordingId });
            }}
          />
        )}
      </Slide>
      <Slide isOpen={mode === 'reply'}>
        <ArgumentComposer
          parentId={argumentId}
          parentText={argument.text}
          onClose={() => {
            setMode(null);
            setIsOpen(true);
          }}
        />
      </Slide>
      <Slide isOpen={mode === 'ask'}>
        {mode === 'ask' && (
          <ClaimComposer
            link={ResearchLink.question}
            parentId={argumentId}
            onClose={(questionId) => {
              setMode(null);
              if (questionId) requestAnimationFrame(() => document.getElementById(`question-${questionId}`)?.focus());
            }}
          />
        )}
      </Slide>
      {hasQuestions && <QuestionList wording={wording} argument={argument} />}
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
