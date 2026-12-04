'use client';

import { useEffect, useState } from 'react';
import { ResearchLink } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import { childrenOf, partsOf, questionsOn } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import ArgumentComposer from './ArgumentComposer';
import ArgumentList from './ArgumentList';
import Icon, { IconName } from './Icon';
import PartList from './PartList';
import QuestionList from './QuestionList';
import { useResearchMode } from './ResearchModeProvider';
import { isMotionWelcome, SLIDE_MS } from './Slide';
import styles from './ResearchMode.module.scss';

export type CheckPlace = 'right' | 'hold' | 'future';

const PLACES: Array<{ place: CheckPlace; icon: IconName }> = [
  { place: 'right', icon: 'chat' },
  { place: 'hold', icon: 'pillars' },
  { place: 'future', icon: 'future' },
];

interface CheckPanelProps {
  wording: WordingView;
  place: CheckPlace;
  onPlace: (place: CheckPlace) => void;
  /** The place opens with its form. */
  isAdding?: boolean;
}

/** Three ways to check a sentence, one shown at a time. */
export default function CheckPanel({ wording, place, onPlace, isAdding: startsAdding = false }: CheckPanelProps) {
  const { t } = useTranslation();
  const { view, location, mayAct } = useResearchMode();
  const [isAdding, setIsAdding] = useState(false);
  const { wordingId } = wording;
  const live = wording.arguments.filter(({ isDeleted }) => !isDeleted).length;
  const premises = partsOf(wording, ResearchLink.premise);
  const consequences = partsOf(wording, ResearchLink.consequence);
  const counts: Record<CheckPlace, number> = {
    right: live + questionsOn(wording, wordingId).length,
    hold: premises.length,
    future: consequences.length,
  };
  const canAdd = wording.replacedAt === null && (view?.writeBlock === null || view?.writeBlock === 'signIn');
  const { part, question } = location;

  // A link to one item opens its place and shows it there
  useEffect(() => {
    const isMine = premises.some(({ partId }) => partId === part) ? 'hold' : consequences.some(({ partId }) => partId === part) ? 'future' : null;
    if (isMine) onPlace(isMine);
    if (question && wording.questions.some(({ questionId }) => questionId === question)) onPlace('right');
    const targetId = part ? `part-${part}` : question ? `question-${question}` : null;
    if (!targetId) return;
    const isSmooth = isMotionWelcome();
    const timer = window.setTimeout(() => {
      const target = document.getElementById(targetId);
      target?.scrollIntoView?.({ block: 'center', behavior: isSmooth ? 'smooth' : 'auto' });
      target?.focus({ preventScroll: true });
    }, isSmooth ? SLIDE_MS : 0);

    return () => window.clearTimeout(timer);
    // Only where the reader goes moves them, not what arrives meanwhile
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part, question, wordingId]);

  return (
    <div className={styles.check}>
      <div className={styles.places} role="group" aria-label={t('researchMode.check')}>
        {PLACES.map(({ place: each, icon }) => (
          <button key={each} type="button" className={styles.chip} aria-pressed={place === each} onClick={() => onPlace(each)}>
            <Icon name={icon} /> {t(`researchMode.place.${each}`)} {counts[each] > 0 && <span className={styles.count}>{counts[each]}</span>}
          </button>
        ))}
      </div>
      {place === 'right' && (
        <div className={styles.place}>
          <QuestionList wording={wording} />
          {live === 0 && !isAdding && <p className={styles.help}>{t('researchMode.noArguments')}</p>}
          {childrenOf(wording, wordingId).length > 0 && <ArgumentList wording={wording} parentId={wordingId} level={0} />}
          {canAdd && !isAdding && (
            <button type="button" className={styles.add} onClick={() => mayAct() && setIsAdding(true)}>
              <Icon name="chatPlus" /> {t('researchMode.addArgument')}
            </button>
          )}
          {isAdding && <ArgumentComposer parentId={wordingId} parentText={wording.text} onClose={() => setIsAdding(false)} />}
        </div>
      )}
      {place === 'hold' && <PartList key={`hold-${startsAdding}`} wording={wording} link={ResearchLink.premise} startsAdding={startsAdding} />}
      {place === 'future' && <PartList key={`future-${startsAdding}`} wording={wording} link={ResearchLink.consequence} startsAdding={startsAdding} />}
    </div>
  );
}
