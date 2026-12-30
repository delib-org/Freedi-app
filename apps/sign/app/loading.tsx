import type { ReactElement } from 'react';
import styles from './loading.module.scss';

export default function Loading(): ReactElement {
  return <div className={styles.launch} role="status" aria-label="WizCol Sign" />;
}
