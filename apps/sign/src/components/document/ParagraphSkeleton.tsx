import clsx from 'clsx';
import styles from './ParagraphSkeleton.module.scss';

interface ParagraphSkeletonProps {
  /** `paragraph`: a whole paragraph still on its way; `row`: one short line under a shown paragraph. */
  variant?: 'paragraph' | 'row';
}

/** Grey text lines shaped like a document paragraph, shown until the real one loads. */
export default function ParagraphSkeleton({ variant = 'paragraph' }: ParagraphSkeletonProps) {
  if (variant === 'row') {
    return (
      <div className={styles.row} aria-hidden="true">
        <div className={clsx('skeleton', styles.line, styles['line--short'])} />
      </div>
    );
  }

  return (
    <div className={styles.paragraph} aria-hidden="true">
      <div className={clsx('skeleton', styles.line)} />
      <div className={clsx('skeleton', styles.line, styles['line--long'])} />
      <div className={clsx('skeleton', styles.line, styles['line--medium'])} />
    </div>
  );
}
