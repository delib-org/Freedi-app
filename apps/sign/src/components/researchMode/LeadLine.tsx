'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import { rememberClosed, rememberUsed } from '@/lib/researchMode/lead';
import type { WordingView } from '@/lib/researchMode/viewTypes';
import Icon from './Icon';
import IconButton from './IconButton';
import { useResearchMode } from './ResearchModeProvider';
import styles from './ResearchMode.module.scss';

/** After a thumb: one tool, offered once. */
export default function LeadLine({ wording }: { wording: WordingView }) {
  const { t } = useTranslation();
  const { documentId, location, lead, setLead, go, wantPlace } = useResearchMode();
  if (lead?.wordingId !== wording.wordingId) return null;
  const isDown = lead.value === -1;

  const use = (): void => {
    rememberUsed(documentId);
    setLead(null);
    go({ show: location.show, paragraph: wording.paragraphId, wording: wording.wordingId });
    wantPlace({ wordingId: wording.wordingId, place: isDown ? 'future' : 'hold', isAdding: true });
  };

  return (
    <div className={styles.lead} role="status">
      <button type="button" className={styles.add} onClick={use}>
        <Icon name={isDown ? 'future' : 'pillars'} /> {t(isDown ? 'researchMode.lead.down' : 'researchMode.lead.up')}
      </button>
      <IconButton
        icon="cross"
        label={t('researchMode.lead.close')}
        onClick={() => {
          rememberClosed(documentId);
          setLead(null);
        }}
      />
    </div>
  );
}
