'use client';

import { useMemo, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import { sanitizeHTML } from '@/lib/utils/sanitize';
import { childrenOf, earlierOf } from '@/lib/researchMode/view';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import ArgumentList from './ArgumentList';
import Icon from './Icon';
import IconButton from './IconButton';
import { HoldsMeter } from './Meters';
import { useResearchMode } from './ResearchModeProvider';
import SentenceMenu from './SentenceMenu';
import WordingNumbers from './WordingNumbers';
import styles from './ResearchMode.module.scss';

function EarlierWording({ wording, isOpen }: { wording: WordingView; isOpen: boolean }) {
  const { t, currentLanguage } = useTranslation();
  const [showNumbers, setShowNumbers] = useState(false);
  const html = useMemo(() => sanitizeHTML(wording.text), [wording.text]);
  const date = wording.replacedAt ? new Date(wording.replacedAt).toLocaleDateString(currentLanguage) : '';

  return (
    <li data-sentence="" id={`wording-${wording.wordingId}`} className={styles.wording} tabIndex={-1}>
      <h4 className={styles.name}>
        {t('researchMode.replacedOn').replace('{date}', date)}
      </h4>
      <div className={styles.argumentText} dir="auto" dangerouslySetInnerHTML={{ __html: html }} />
      <SentenceMenu>
        <HoldsMeter wording={wording} />
        <IconButton
          icon="chart"
          label={t(showNumbers ? 'researchMode.hideNumbers' : 'researchMode.showNumbers')}
          aria-expanded={showNumbers}
          onClick={() => setShowNumbers(!showNumbers)}
        />
      </SentenceMenu>
      {showNumbers && <WordingNumbers wording={wording} />}
      {childrenOf(wording, wording.wordingId).length > 0 && (
        <details open={isOpen}>
          <summary className={styles.summary}>
            {t('researchMode.arguments')} ({wording.arguments.filter(({ isDeleted }) => !isDeleted).length})
          </summary>
          <ArgumentList wording={wording} parentId={wording.wordingId} level={0} />
        </details>
      )}
    </li>
  );
}

/** Texts that were current, with their last numbers and their arguments. */
export default function EarlierWordings({ paragraphId }: { paragraphId: string }) {
  const { t } = useTranslation();
  const { view, location } = useResearchMode();
  const earlier = view ? earlierOf(view, paragraphId) : [];
  if (earlier.length === 0) return null;

  const isLinked = earlier.some(({ wordingId }) => wordingId === location.wording);

  // Keyed by the link, so a new one opens it again
  return (
    <details key={location.wording} open={isLinked}>
      <summary className={styles.summary}>
        <Icon name="history" /> {t('researchMode.earlierWordings')} ({earlier.length})
      </summary>
      <ul className={styles.plain}>
        {earlier.map((wording) => (
          <EarlierWording key={wording.wordingId} wording={wording} isOpen={wording.wordingId === location.wording} />
        ))}
      </ul>
    </details>
  );
}
