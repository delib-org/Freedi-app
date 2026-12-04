import clsx from 'clsx';
import styles from './ResearchMode.module.scss';

interface SentenceMenuProps {
  className?: string;
  children: React.ReactNode;
}

/** What can be done with a sentence; it slides open under it, as elsewhere in Sign. */
export default function SentenceMenu({ className, children }: SentenceMenuProps) {
  return (
    <div data-menu="" className={styles.reveal}>
      <div className={clsx(styles.menu, className)}>{children}</div>
    </div>
  );
}
