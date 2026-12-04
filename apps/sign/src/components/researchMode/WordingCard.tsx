'use client';

import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { ResearchLink } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { DiffView } from '@/components/versionControl/DiffView';
import { sanitizeHTML } from '@/lib/utils/sanitize';
import { allWordings, earlierOf, failedParts, isAnswer, isOpenQuestion, leadingAnswer, replacementOf, shortText } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import { useAuthorName } from './AuthorName';
import CheckPanel, { CheckPlace } from './CheckPanel';
import ClaimComposer from './ClaimComposer';
import Icon from './Icon';
import IconButton from './IconButton';
import LeadLine from './LeadLine';
import { HoldsMeter } from './Meters';
import { useResearchMode } from './ResearchModeProvider';
import Slide from './Slide';
import SentenceMenu from './SentenceMenu';
import WordingEvaluation from './WordingEvaluation';
import WordingNumbers from './WordingNumbers';
import { hint } from './hint';
import styles from './ResearchMode.module.scss';

interface WordingCardProps {
  wording: WordingView;
  current: WordingView | undefined;
  siblings: WordingView[];
  isOpen: boolean;
  onImprove: (base: WordingView) => void;
  /** The paragraph as the page shows it, right above. */
  textAbove?: string;
  /** The form for improving this wording. */
  composer?: React.ReactNode;
  /** Opens the proposals, for the current wording. */
  opener?: React.ReactNode;
  /** A closed paragraph offers only what starts something. */
  isBrief?: boolean;
}

export default function WordingCard({ wording, current, siblings, isOpen, onImprove, textAbove, composer, opener, isBrief = false }: WordingCardProps) {
  const { t, currentLanguage } = useTranslation();
  const authorName = useAuthorName();
  const { view, location, go, write, mayAct, wanted } = useResearchMode();
  const [place, setPlace] = useState<CheckPlace>('right');
  const [isAdding, setIsAdding] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [showNumbers, setShowNumbers] = useState(false);
  const { wordingId, isCurrent } = wording;
  const isOfQuestion = isAnswer(view, wording);
  useEffect(() => {
    if (wanted?.wordingId !== wordingId) return;
    setPlace(wanted.place);
    setIsAdding(wanted.isAdding);
  }, [wanted, wordingId]);
  const choosePlace = (next: CheckPlace): void => {
    setIsAdding(false);
    setPlace(next);
  };
  const html = useMemo(() => sanitizeHTML(wording.text), [wording.text]);
  const replacedText = isCurrent && view ? earlierOf(view, wording.paragraphId)[0] : undefined;
  const improved = view && allWordings(view).find((each) => each.wordingId === wording.improvesOn);
  const newer = siblings.filter((each) => each.improvesOn === wordingId);
  const isReadOnly = view?.writeBlock === 'frozen' || view?.writeBlock === 'readOnly';
  const leaderId = view && (isOfQuestion ? leadingAnswer(view, wording.paragraphId)?.wordingId : replacementOf(view, wording.paragraphId)?.candidateId);
  const isLeading = leaderId === wordingId;
  const pending = wording.score?.pendingCount ?? 0;
  const liveArguments = wording.arguments.filter(({ isDeleted }) => !isDeleted);
  const canWithdraw = wording.isMine && !isCurrent && view?.writeBlock === null && liveArguments.every(({ isCarried }) => isCarried) && wording.evaluators === 0;
  const failed = failedParts(wording);
  const openQuestions = wording.questions.filter(isOpenQuestion);
  const blockedLabel = t('researchMode.blockedBy').replace('{part}', () => failed.map(({ text }) => text).join(' · '));
  const questionsLabel = t('researchMode.openQuestions').replace('{n}', String(openQuestions.length));
  const answered = view && allWordings(view).flatMap(({ questions }) => questions).find(({ questionId }) => questionId === wording.answers);
  const openPlace = (next: CheckPlace): void => {
    setPlace(next);
    if (!isOpen) open(wordingId);
  };
  const open = (wordingIdToOpen: string): void =>
    go({ show: location.show, paragraph: wording.paragraphId, wording: wordingIdToOpen });

  const name = authorName(wording);
  const showText = !isCurrent || wording.text !== textAbove;

  return (
    <li
      data-sentence={isCurrent ? undefined : ''}
      id={`wording-${wordingId}`}
      className={clsx(styles.wording, isCurrent && styles['wording--current'], isLeading && styles['wording--leading'])}
      tabIndex={-1}
      aria-label={t(isCurrent ? 'researchMode.currentWording' : isOfQuestion ? 'researchMode.proposedAnswer' : 'researchMode.proposedWording')}
    >
      {!isCurrent && (
        <div className={styles.head}>
          <span className={styles.name} dir="auto">{name}</span>
          {isLeading && (
            <span className={styles.crown} role="img" aria-label={t('researchMode.leads')} data-hint-tap="" {...hint(t('researchMode.leads'), isOfQuestion ? undefined : t('researchMode.hint.leads'))}>
              <Icon name="crown" />
            </span>
          )}
          {improved && (
            <IconButton
              icon="branch"
              label={t('researchMode.improvesOn').replace('{wording}', () => shortText(improved.text))}
              onClick={() => open(improved.wordingId)}
            />
          )}
          {answered && (
            <IconButton
              icon="hand"
              className={styles.questionKey}
              label={t('researchMode.answersTo').replace('{question}', () => shortText(answered.text))}
              onClick={() => go({ show: location.show, question: answered.questionId })}
            />
          )}
          {newer.map((each) => (
            <IconButton
              key={each.wordingId}
              icon="sparkle"
              label={t('researchMode.improvedBy').replace('{wording}', () => shortText(each.text))}
              onClick={() => open(each.wordingId)}
            />
          ))}
        </div>
      )}

      {showDiff && current ? (
        <DiffView currentText={current.text} proposedText={wording.text} />
      ) : !showText ? (
        <span className={styles.visuallyHidden}>{t('researchMode.textAbove')}</span>
      ) : isCurrent ? (
        <div className={styles.wordingText} dir="auto" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        // Researchers write plain text; showing it as text cannot run anything
        <p className={styles.wordingText} dir="auto">{wording.text}</p>
      )}
      {wording.note && <p className={styles.help} dir="auto">{wording.note}</p>}

      <SentenceMenu className={styles.measures}>
        <WordingEvaluation wording={wording} />
        <HoldsMeter wording={wording} />
        <div className={styles.work}>
        <div className={styles.group}>
        <button
          type="button"
          className={styles.add}
          aria-expanded={isOpen}
          {...hint(t('researchMode.check'), t('researchMode.hint.check'))}
          onClick={() => (isOpen ? go({ show: location.show, paragraph: wording.paragraphId }) : open(wordingId))}
        >
          <Icon name="search" /> <span className={styles.roomy}>{t('researchMode.check')}</span>
          {pending > 0 && (
            <span className={styles.pending}>
              <Icon name="hourglass" /> {pending}
              <span className={styles.visuallyHidden}>{t('researchMode.waiting')}</span>
            </span>
          )}
        </button>
        {wording.replacedAt === null && (view?.writeBlock === null || view?.writeBlock === 'signIn') && (
          <button
            type="button"
            className={clsx(styles.add, styles.questionKey)}
            {...hint(t('researchMode.ask'), t('researchMode.hint.ask'))}
            onClick={() => mayAct() && setIsAsking(true)}
          >
            <Icon name="hand" /> <span className={styles.roomy}>{t('researchMode.ask')}</span>
          </button>
        )}
        {failed.length > 0 ? (
          <button type="button" className={clsx(styles.add, styles.blocked)} {...hint(blockedLabel)} onClick={() => openPlace('hold')}>
            <Icon name="blocked" /> {t('researchMode.blocked')}
          </button>
        ) : (
          openQuestions.length > 0 && (
            <button type="button" className={clsx(styles.add, styles.questionKey)} {...hint(questionsLabel)} onClick={() => openPlace('right')}>
              <Icon name="hand" /> <span className={styles.roomy}>{t('researchMode.openQuestions').replace('{n}', '')}</span> {openQuestions.length}
            </button>
          )
        )}
        </div>
        {opener}
        <div className={styles.tools}>
        {!isReadOnly && view?.canPropose && isCurrent && (
          <button
            type="button"
            className={styles.add}
            {...hint(t('researchMode.proposeWording'))}
            onClick={() => {
              if (mayAct()) onImprove(wording);
            }}
          >
            <Icon name="pencil" /> <span className={styles.roomy}>{t('researchMode.proposeWording')}</span>
          </button>
        )}
        {!isReadOnly && view?.canPropose && !isCurrent && (
          <IconButton
            icon="pencil"
            label={t(isOfQuestion ? 'researchMode.improveAnswer' : 'researchMode.improveWording')}
            more={t('researchMode.hint.improve')}
            onClick={() => {
              if (!mayAct()) return;
              onImprove(wording);
            }}
          />
        )}
        {!isCurrent && current && (
          <IconButton
            icon="compare"
            label={t('researchMode.showDifferences')}
            more={t('researchMode.hint.compare')}
            aria-pressed={showDiff}
            onClick={() => setShowDiff(!showDiff)}
          />
        )}
        {(!isCurrent || isOpen) && (
          <IconButton
            icon="chart"
            label={t(showNumbers ? 'researchMode.hideNumbers' : 'researchMode.showNumbers')}
            more={t('researchMode.hint.numbers')}
            aria-expanded={showNumbers}
            onClick={() => setShowNumbers(!showNumbers)}
          />
        )}
        {!isBrief && replacedText?.replacedAt && (
          <IconButton
            icon="history"
            label={t('researchMode.replaced').replace('{date}', new Date(replacedText.replacedAt).toLocaleDateString(currentLanguage))}
            onClick={() => open(replacedText.wordingId)}
          />
        )}
        {canWithdraw && !isWithdrawing && (
          <IconButton icon="trash" label={t('Delete')} onClick={() => setIsWithdrawing(true)} />
        )}
        </div>
        </div>
      </SentenceMenu>
      <LeadLine wording={wording} />
      {canWithdraw && isWithdrawing && (
        <div className={styles.group}>
          <Button
            size="small"
            autoFocus
            onClick={() => void write(`/api/suggestions/${wording.paragraphId}`, 'DELETE', { suggestionId: wordingId })}
          >
            {t('researchMode.confirmDelete')}
          </Button>
          <Button size="small" variant="ghost" className={styles.key} onClick={() => setIsWithdrawing(false)}>
            {t('Cancel')}
          </Button>
        </div>
      )}
      <Slide isOpen={showNumbers}>
        <WordingNumbers wording={wording} />
      </Slide>
      <Slide isOpen={composer !== undefined && composer !== null}>{composer}</Slide>
      <Slide isOpen={isAsking}>
        {isAsking && (
          <ClaimComposer
            link={ResearchLink.question}
            parentId={wordingId}
            onClose={(questionId) => {
              setIsAsking(false);
              if (questionId) go({ show: location.show, question: questionId });
            }}
          />
        )}
      </Slide>
      <Slide isOpen={isOpen}>
        <div className={clsx(isCurrent && styles.panel)}>
          <CheckPanel wording={wording} place={place} onPlace={choosePlace} isAdding={isAdding} />
        </div>
      </Slide>
    </li>
  );
}
