'use client';

import clsx from 'clsx';
import Icon, { IconName } from './Icon';
import styles from './ResearchMode.module.scss';

interface IconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  icon: IconName;
  /** Read aloud, and shown on hover. */
  label: string;
  count?: number;
  tone?: 'agree' | 'disagree' | 'neutral' | 'alert';
  isBoxed?: boolean;
}

/** An action as an icon, with a number when there is one. */
export default function IconButton({ icon, label, count, tone, isBoxed, className, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      className={clsx(styles.icon, tone && styles[`icon--${tone}`], isBoxed && styles['icon--boxed'], className)}
      aria-label={count === undefined ? label : `${label} (${count})`}
      title={label}
      {...rest}
    >
      <Icon name={icon} />
      {count !== undefined && <span className={styles.count}>{count}</span>}
    </button>
  );
}
