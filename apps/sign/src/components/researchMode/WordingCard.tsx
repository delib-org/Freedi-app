'use client';

import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { DiffView } from '@/components/versionControl/DiffView';
import { sanitizeHTML } from '@/lib/utils/sanitize';
import { allWordings, childrenOf, earlierOf, replacementOf, shortText } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import ArgumentComposer from './ArgumentComposer';
import ArgumentList from './ArgumentList';
import { useAuthorName } from './AuthorName';
import Icon from './Icon';
import IconButton from './IconButton';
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
  const { view, location, go, write, mayAct } = useResearchMode();
  const [isAdding, setIsAdding] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [showNumbers, setShowNumbers] = useState(false);
  const { wordingId, isCurrent } = wording;
  const html = useMemo(() => sanitizeHTML(wording.text), [wording.text]);
  const replacedText = isCurrent && view ? earlierOf(view, wording.paragraphId)[0] : undefined;
  const improved = view && allWordings(view).find((each) => each.wordingId === wording.improvesOn);
  const newer = siblings.filter((each) => each.improvesOn === wordingId);
  const isReadOnly = view?.writeBlock === 'frozen' || view?.writeBlock === 'readOnly';
  const isLeading = view !== null && replacementOf(view, wording.paragraphId)?.candidateId === wordingId;
  const pending = wording.score?.pendingCount ?? 0;
  const liveArguments = wording.arguments.filter(({ isDeleted }) => !isDeleted);
  const canWithdraw = wording.isMine && !isCurrent && view?.writeBlock === null && liveArguments.length === 0 && wording.evaluators === 0;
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
      aria-label={t(isCurrent ? 'researchMode.currentWording' : 'researchMode.proposedWording')}
    >
      {!isCurrent && (
        <div className={styles.head}>
          <span className={styles.name} dir="auto">{name}</span>
          {isLeading && (
            <span className={styles.crown} role="img" aria-label={t('researchMode.leads')} data-hint-tap="" {...hint(t('researchMode.leads'), t('researchMode.hint.leads'))}>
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
        <IconButton
          icon="chat"
          label={t('researchMode.arguments')}
          more={t('researchMode.hint.arguments')}
          count={liveArguments.length}
          aria-expanded={isOpen}
          onClick={() => (isOpen ? go({ show: location.show, paragraph: wording.paragraphId }) : open(wordingId))}
        />
        {pending > 0 && (
          <span className={styles.pending} role="img" aria-label={`${t('researchMode.waiting')}: ${pending}`} data-hint-tap="" {...hint(t('researchMode.waiting'), t('researchMode.hint.waiting'))}>
            <Icon name="hourglass" /> {pending}
          </span>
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
            label={t('researchMode.improveWording')}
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
      <Slide isOpen={isOpen}>
        <div className={clsx(isCurrent && styles.panel)}>
          {liveArguments.length === 0 && !isAdding && <p className={styles.help}>{t('researchMode.noArguments')}</p>}
          {childrenOf(wording, wordingId).length > 0 && <ArgumentList wording={wording} parentId={wordingId} level={0} />}
          {!isReadOnly && !isAdding && (
            <button
              type="button"
              className={styles.add}
              onClick={() => {
                if (mayAct()) setIsAdding(true);
              }}
            >
              <Icon name="chatPlus" /> {t('researchMode.addArgument')}
            </button>
          )}
          {isAdding && (
            <ArgumentComposer parentId={wordingId} parentText={wording.text} onClose={() => setIsAdding(false)} />
          )}
        </div>
      </Slide>
    </li>
  );
}
