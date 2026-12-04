'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import styles from './ResearchMode.module.scss';

interface ConfirmKeysProps {
  /** What saying yes does, when the words of the key do not say it all. */
  help?: string;
  yes: string;
  onYes: () => void;
  onCancel: () => void;
}

export default function ConfirmKeys({ help, yes, onYes, onCancel }: ConfirmKeysProps) {
  const { t } = useTranslation();

  return (
    <div>
      {help && <p className={styles.help}>{help}</p>}
      <div className={styles.group}>
        <Button size="small" autoFocus onClick={onYes}>{yes}</Button>
        <Button size="small" variant="ghost" className={styles.key} onClick={onCancel}>{t('Cancel')}</Button>
      </div>
    </div>
  );
}
