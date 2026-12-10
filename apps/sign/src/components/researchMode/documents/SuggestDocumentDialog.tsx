'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { familyOfDocumentPath } from '@/lib/researchMode/documentsClient';
import DocumentsDialog from './DocumentsDialog';
import SuggestSteps from './SuggestSteps';
import { useFamily } from './useFamily';
import researchStyles from '../ResearchMode.module.scss';

interface SuggestDocumentDialogProps {
  /** The document the reader suggests from. */
  documentId: string;
  onClose: () => void;
}

/** Suggest another document: over the document or over the list. */
export default function SuggestDocumentDialog({ documentId, onClose }: SuggestDocumentDialogProps) {
  const { t } = useTranslation();
  const { family, status, reload } = useFamily(familyOfDocumentPath(documentId));

  return (
    <DocumentsDialog title={t('researchMode.docs.suggest')} onClose={onClose}>
      {status === 'loading' && <p role="status" className={researchStyles.help}>{t('Loading...')}</p>}
      {status !== 'loading' && status !== 'ready' && (
        <div role="alert" className={researchStyles.plain}>
          <p className={researchStyles.help}>{t('researchMode.docs.loadFailed')}</p>
          <Button variant="secondary" onClick={() => void reload()}>{t('researchMode.docs.retry')}</Button>
        </div>
      )}
      {status === 'ready' && family && <SuggestSteps documentId={documentId} family={family} reload={reload} />}
    </DocumentsDialog>
  );
}
