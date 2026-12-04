'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { ResearchLink } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import { childrenOf, partStateOf, PartState, partWaitsForMe, scopeOf } from '@/lib/researchMode/view';
import type { PartView, WordingView } from '@/lib/researchMode/viewTypes';
import ArgumentComposer from './ArgumentComposer';
import ArgumentList from './ArgumentList';
import { useAuthorName } from './AuthorName';
import ConfirmKeys from './ConfirmKeys';
import Icon, { IconName } from './Icon';
import IconButton from './IconButton';
import { useResearchMode } from './ResearchModeProvider';
import Slide from './Slide';
import { hint } from './hint';
import styles from './ResearchMode.module.scss';

const FACES = [
  { value: -1, face: 1 },
  { value: -0.5, face: 2 },
  { value: 0, face: 3 },
  { value: 0.5, face: 4 },
  { value: 1, face: 5 },
] as const;

const PART_STATE: Record<PartState, { icon: IconName; tone: 'stands' | 'falls' | 'undecided'; key: string }> = {
  waiting: { icon: 'shield', tone: 'undecided', key: 'researchMode.partState.waiting' },
  holds: { icon: 'shieldCheck', tone: 'stands', key: 'researchMode.partState.holds' },
  failed: { icon: 'shieldCross', tone: 'falls', key: 'researchMode.partState.failed' },
  undecided: { icon: 'shieldEven', tone: 'undecided', key: 'researchMode.undecided' },
  notNeeded: { icon: 'shield', tone: 'undecided', key: 'researchMode.partState.notNeeded' },
};
const LIKELY_KEY: Record<PartState, string> = {
  waiting: 'researchMode.notJudged',
  holds: 'researchMode.likely',
  failed: 'researchMode.unlikely',
  undecided: 'researchMode.undecided',
  notNeeded: 'researchMode.notJudged',
};

interface PartItemProps {
  wording: WordingView;
  part: PartView;
}

/** One claim, its one question, and big keys. */
export default function PartItem({ wording, part }: PartItemProps) {
  const { t } = useTranslation();
  const authorName = useAuthorName();
  const { view, write, mayAct } = useResearchMode();
  const [mode, setMode] = useState<'argue' | 'delete' | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const { partId, link, isMine } = part;
  const isConsequence = link === ResearchLink.consequence;
  const scope = scopeOf(wording, part);
  const state = partStateOf(wording, part);
  const { icon, tone, key } = PART_STATE[state];
  const stateLabel = t(isConsequence ? LIKELY_KEY[state] : key);
  const isLive = wording.replacedAt === null;
  const mayWrite = view?.writeBlock === null;
  const canAct = isLive && (mayWrite || view?.writeBlock === 'signIn');
  const isOthersCase = isMine || (!isConsequence && part.isInMyWording);
  const isTested = part.endorsements + part.rejections + part.notNeeded + part.arguments.length > 0;
  const canDelete = mayWrite && (view?.isAdmin === true || (isMine && !isTested && !part.isFromAnswer));
  const live = part.arguments.filter(({ isDeleted }) => !isDeleted).length;
  const others = part.wordingIds.filter((id) => id !== wording.wordingId && view?.wordings.some(({ wordingId }) => wordingId === id)).length;

  const save = async (body: object, isChosen: boolean): Promise<void> => {
    if (!mayAct() || isSaving) return;
    setIsSaving(true);
    await write(`/api/research/arguments/${partId}/examination`, isChosen ? 'DELETE' : 'POST', body);
    setIsSaving(false);
  };
  const answers = isConsequence
    ? [
        { label: 'researchMode.will.true', vote: 'endorse', isChosen: part.myVote === 1, count: part.endorsements },
        { label: 'researchMode.will.notTrue', vote: 'reject', isChosen: part.myVote === -1, count: part.rejections },
        { label: 'researchMode.cannotJudge', vote: 'cannotJudge', isChosen: part.myVote === 0, count: 0 },
      ]
    : [
        { label: 'researchMode.part.true', vote: 'endorse', isChosen: !part.isMyNotNeeded && part.myVote === 1, count: part.endorsements },
        { label: 'researchMode.part.notTrue', vote: 'reject', isChosen: !part.isMyNotNeeded && part.myVote === -1, count: part.rejections },
        { label: 'researchMode.part.notNeeded', vote: null, isChosen: part.isMyNotNeeded, count: part.notNeeded },
      ];
  const canJudge = canAct && !isOthersCase;
  const groupLabel = t(isConsequence ? 'researchMode.willHappen' : 'researchMode.partQuestion');

  return (
    <li
      id={`part-${partId}`}
      tabIndex={-1}
      className={styles.partItem}
      data-lesser={isConsequence && state === 'failed' ? '' : undefined}
    >
      <span className={styles.meta}>
        <span className={styles.name} dir="auto">{authorName(part)}</span>
        {partWaitsForMe(wording, part) && mayWrite && (
          <span className={styles.pending} role="img" aria-label={t('researchMode.waiting')} data-hint-tap="" {...hint(t('researchMode.waiting'))}>
            <Icon name="hourglass" />
          </span>
        )}
        <span className={clsx(styles.verdict, styles[`verdict--${tone}`])} data-verdict="">
          <Icon name={icon} /> <span>{stateLabel}</span>
        </span>
      </span>
      <p className={styles.argumentText} dir="auto">{part.text}</p>
      {(part.isFromAnswer || others > 0) && (
        <p className={styles.help}>
          {[part.isFromAnswer && t('researchMode.partFromAnswer'), others > 0 && t('researchMode.partShared').replace('{n}', String(others))]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <div className={styles.group} role="group" aria-label={groupLabel}>
        <span className={styles.asking}>{groupLabel}</span>
        {answers.map(({ label, vote, isChosen, count }) =>
          canJudge ? (
            <button
              key={label}
              type="button"
              className={styles.chip}
              aria-pressed={isChosen}
              disabled={isSaving}
              {...(vote === null ? hint(t(label), t('researchMode.hint.notNeeded')) : {})}
              onClick={() =>
                void save(vote === null ? { facet: 'notNeeded', wordingId: wording.wordingId } : { vote, wordingId: wording.wordingId }, isChosen)
              }
            >
              {t(label)} {count > 0 && <span className={styles.count}>{count}</span>}
            </button>
          ) : (
            count > 0 && <span key={label} className={styles.help}>{t(label)}: {count}</span>
          )
        )}
        {isLive && mayWrite && isOthersCase && (
          <span className={styles.help}>{t(isMine ? 'researchMode.ownItem' : 'researchMode.ownWordingCarried')}</span>
        )}
      </div>
      {isConsequence && (
        <div className={styles.group} role="group" aria-label={t('researchMode.howGood')}>
          <span className={styles.asking} data-hint-tap="" {...hint(t('researchMode.howGood'), t('researchMode.hint.howGood'))}>
            {t('researchMode.howGood')}
          </span>
          <span className={styles.segments}>
            {FACES.map(({ value, face }) => (
              <IconButton
                key={face}
                icon={`face${face}`}
                label={t(`researchMode.face.${face}`)}
                aria-pressed={part.myWanted === value}
                disabled={isSaving || !canAct}
                onClick={() => void save({ facet: 'wanted', vote: value }, part.myWanted === value)}
              />
            ))}
          </span>
          {part.wantedCount > 0 && <span className={styles.tally}><Icon name="person" /> {part.wantedCount}</span>}
        </div>
      )}
      <div className={styles.group}>
        {canAct && (
          <IconButton icon="chatPlus" label={t('researchMode.addArgumentOnThis')} onClick={() => mayAct() && setMode('argue')} />
        )}
        {live > 0 && (
          <IconButton
            icon="chat"
            label={t('researchMode.arguments')}
            count={live}
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          />
        )}
        {canDelete && <IconButton icon="trash" label={t('Delete')} onClick={() => setMode('delete')} />}
      </div>
      {mode === 'delete' && (
        <ConfirmKeys
          yes={t('researchMode.confirmDelete')}
          onYes={() => void write(`/api/research/arguments/${partId}`, 'DELETE')}
          onCancel={() => setMode(null)}
        />
      )}
      <Slide isOpen={mode === 'argue'}>
        {mode === 'argue' && (
          <ArgumentComposer
            parentId={partId}
            parentText={part.text}
            onClose={() => {
              setMode(null);
              setIsOpen(true);
            }}
          />
        )}
      </Slide>
      <Slide isOpen={isOpen && childrenOf(scope, partId).length > 0}>
        <ArgumentList wording={scope} parentId={partId} level={1} />
      </Slide>
    </li>
  );
}
