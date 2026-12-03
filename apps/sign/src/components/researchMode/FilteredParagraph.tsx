'use client';

import clsx from 'clsx';
import { matchesFilter } from '@/lib/researchMode/view';
import { useResearchMode } from './ResearchModeProvider';
import ParagraphWordings from './ParagraphWordings';
import styles from './ResearchMode.module.scss';

interface FilteredParagraphProps {
  paragraphId: string;
  hasWordings: boolean;
  /** The paragraph as the page shows it. */
  text?: string;
  children: React.ReactNode;
}

/** A paragraph of a Research Mode document; a filter leaves only what matches. */
export default function FilteredParagraph({ paragraphId, hasWordings, text, children }: FilteredParagraphProps) {
  const { view, status, location } = useResearchMode();
  const show = location.show ?? 'all';
  const isFiltered = view !== null && status !== 'off' && show !== 'all' && location.paragraph !== paragraphId;
  if (isFiltered && (!hasWordings || !matchesFilter(view, paragraphId, show))) return null;

  if (!hasWordings || status === 'off') return <>{children}</>;

  return (
    <div data-sentence="" className={clsx(styles.paper, location.paragraph === paragraphId && styles['paper--open'])}>
      <div className={styles.paperText}>{children}</div>
      <ParagraphWordings paragraphId={paragraphId} textAbove={text} />
    </div>
  );
}
