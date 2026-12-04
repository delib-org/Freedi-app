'use client';

import { useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import IconButton from '../IconButton';
import { useResearchMode } from '../ResearchModeProvider';
import SuggestDocumentDialog from './SuggestDocumentDialog';

/** In the work bar: start another whole document. Absent where the reader may not write. */
export default function SuggestDocumentKey() {
  const { t } = useTranslation();
  const { documentId, view, mayAct } = useResearchMode();
  const [isOpen, setIsOpen] = useState(false);
  // A guest sees it and is sent to sign in; a reader and a frozen document do not
  const mayWrite = view !== null && (view.writeBlock === null || view.writeBlock === 'signIn');
  if (!mayWrite) return null;

  return (
    <>
      <IconButton
        icon="documentPlus"
        label={t('researchMode.docs.suggest')}
        more={t('researchMode.docs.hint.suggest')}
        aria-haspopup="dialog"
        onClick={() => {
          if (mayAct()) setIsOpen(true);
        }}
      />
      {isOpen && <SuggestDocumentDialog documentId={documentId} onClose={() => setIsOpen(false)} />}
    </>
  );
}
