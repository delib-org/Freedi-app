'use client';

import { useState } from 'react';
import { ResearchLink } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import {
  CONSEQUENCE_GROUPS,
  consequenceGroup,
  nextWaiting,
  orderParts,
  partsOf,
} from '@/lib/researchMode/view';
import type { PartView, WordingView } from '@/lib/researchMode/viewTypes';
import ClaimComposer from './ClaimComposer';
import Icon from './Icon';
import PartItem from './PartItem';
import { useResearchMode } from './ResearchModeProvider';
import SuggestedParts from './SuggestedParts';
import Slide from './Slide';
import { useSeenOrder } from './useSeenOrder';
import styles from './ResearchMode.module.scss';

const TITLES = {
  [ResearchLink.premise]: { title: 'researchMode.parts', none: 'researchMode.noParts', add: 'researchMode.addPart' },
  [ResearchLink.consequence]: { title: 'researchMode.consequences', none: 'researchMode.noConsequences', add: 'researchMode.addConsequence' },
} as const;

interface PartListProps {
  wording: WordingView;
  link: PartView['link'];
  startsAdding?: boolean;
}

/** What must hold, or what would follow. */
export default function PartList({ wording, link, startsAdding = false }: PartListProps) {
  const { t } = useTranslation();
  const { view, location, go, mayAct } = useResearchMode();
  const [isAdding, setIsAdding] = useState(startsAdding);
  const { title, none, add } = TITLES[link];
  const parts = useSeenOrder(`${wording.wordingId}-${link}`, orderParts(wording, partsOf(wording, link)), ({ partId }) => partId);
  const canAdd = wording.replacedAt === null && (view?.writeBlock === null || view?.writeBlock === 'signIn');
  const next = view && view.writeBlock === null && location.part ? nextWaiting(view, location) : undefined;

  const list = (some: PartView[]): React.ReactNode => (
    <ul className={styles.partList}>
      {some.map((part) => (
        <PartItem key={part.partId} wording={wording} part={part} />
      ))}
    </ul>
  );
  const groups = CONSEQUENCE_GROUPS.map((group) => ({ group, items: parts.filter((part) => consequenceGroup(part) === group) })).filter(
    ({ items }) => items.length > 0
  );

  return (
    <section aria-label={t(title)} className={styles.place}>
      {parts.length === 0 && !isAdding && <p className={styles.help}>{t(none)}</p>}
      {link === ResearchLink.premise && parts.length > 0 && <p className={styles.help}>{t('researchMode.partHelp')}</p>}
      {link === ResearchLink.consequence && groups.length > 0
        ? groups.map(({ group, items }) => (
            <section key={group}>
              <h5 className={styles.sideTitle}>{t(`researchMode.group.${group}`)}</h5>
              {list(items)}
            </section>
          ))
        : list(parts)}
      {canAdd && !isAdding && (
        <div className={styles.group}>
          <button type="button" id={`add-${link}-${wording.wordingId}`} className={styles.add} onClick={() => mayAct() && setIsAdding(true)}>
            <Icon name="plus" /> {t(add)}
          </button>
        </div>
      )}
      <Slide isOpen={isAdding}>
        {isAdding && <ClaimComposer link={link} parentId={wording.wordingId} onClose={() => setIsAdding(false)} />}
      </Slide>
      {canAdd && <SuggestedParts wording={wording} link={link} />}
      {next && (
        <Button variant="secondary" className={styles.key} onClick={() => go({ show: location.show, ...next.location })}>
          {t('researchMode.next')}
        </Button>
      )}
    </section>
  );
}
