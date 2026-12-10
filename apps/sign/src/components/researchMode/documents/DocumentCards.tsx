'use client';

import { useRef, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import type { FamilyDocumentView, FamilyView } from '@/types/documentFamily';
import DocumentCard from './DocumentCard';
import IconButton from '../IconButton';
import researchStyles from '../ResearchMode.module.scss';
import styles from './Documents.module.scss';

const PAGE_SIZE = 10;

/** The server's order on the first load, kept while the page is open: a document never jumps away. */
function useFrozenOrder(documents: FamilyDocumentView[]): FamilyDocumentView[] {
  const orderRef = useRef<string[]>([]);
  const known = new Set(orderRef.current);
  const arrived = documents.filter(({ documentId }) => !known.has(documentId)).map(({ documentId }) => documentId);
  orderRef.current = [...orderRef.current, ...arrived];
  const byId = new Map(documents.map((document) => [document.documentId, document]));

  return orderRef.current.flatMap((id) => byId.get(id) ?? []);
}

interface DocumentCardsProps {
  family: FamilyView;
  fromId: string | undefined;
  isGuest: boolean;
  onSignIn: () => void;
  onChanged: () => void;
}

/** My drafts first, then the published documents, most wanted first. */
export default function DocumentCards({ family, fromId, isGuest, onSignIn, onChanged }: DocumentCardsProps) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(PAGE_SIZE);
  const [showNumbers, setShowNumbers] = useState(false);
  const ordered = useFrozenOrder(family.documents);
  const drafts = ordered.filter(({ isDraft, isMine }) => isDraft && isMine);
  const published = ordered.filter(({ isDraft }) => !isDraft);
  const hidden = published.length - shown;

  const cardOf = (document: FamilyDocumentView) => (
    <DocumentCard
      key={document.documentId}
      document={document}
      scale={family.scale}
      isHere={document.documentId === fromId}
      showNumbers={showNumbers}
      isGuest={isGuest}
      mayWrite={family.mayWrite}
      onSignIn={onSignIn}
      onChanged={onChanged}
    />
  );

  return (
    <>
      {drafts.length > 0 && (
        <section aria-labelledby="your-drafts">
          <h2 id="your-drafts" className={styles.sectionTitle}>{t('researchMode.docs.yourDrafts')}</h2>
          <ul className={styles.cards}>{drafts.map(cardOf)}</ul>
        </section>
      )}
      <section aria-labelledby="documents-order">
        <div className={researchStyles.group}>
          <h2 id="documents-order" className={styles.sectionTitle}>
            {t(published.length > 1 ? 'researchMode.docs.order' : 'researchMode.docs.onlyOne')}
          </h2>
          <span className={researchStyles.spacer} />
          <IconButton
            icon="chart"
            label={t(showNumbers ? 'researchMode.hideNumbers' : 'researchMode.showNumbers')}
            more={t('researchMode.hint.numbers')}
            aria-expanded={showNumbers}
            onClick={() => setShowNumbers(!showNumbers)}
          />
        </div>
        <ul className={styles.cards}>{published.slice(0, shown).map(cardOf)}</ul>
        {hidden > 0 && (
          <button type="button" className={researchStyles.linkButton} onClick={() => setShown(shown + PAGE_SIZE)}>
            {t('researchMode.showMore').replace('{n}', String(Math.min(hidden, PAGE_SIZE)))}
          </button>
        )}
      </section>
    </>
  );
}
