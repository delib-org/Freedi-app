'use client';

import { useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { deleteDraft, familyOfDocumentPath, NO_PARAGRAPH, publishDraft } from '@/lib/researchMode/documentsClient';
import ConfirmKeys from '../ConfirmKeys';
import { listPath } from './paths';
import type { FamilyView } from '@/types/documentFamily';
import { useFamily } from './useFamily';
import researchStyles from '../ResearchMode.module.scss';
import styles from './Documents.module.scss';

type Asking = 'publish' | 'delete' | null;
type Problem = 'empty' | 'notSaved' | null;

interface DraftBarProps {
  documentId: string;
  /** The editor offers a preview; the preview offers the editor. */
  place: 'editor' | 'view';
}

function DraftKeys({ documentId, place, family }: DraftBarProps & { family: FamilyView }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState<Asking>(null);
  const [problem, setProblem] = useState<Problem>(null);
  const [isSaving, setIsSaving] = useState(false);

  const act = async (): Promise<void> => {
    setIsSaving(true);
    setProblem(null);
    const answer = asking === 'publish' ? await publishDraft(documentId) : await deleteDraft(documentId);
    if (answer.ok) {
      // A full load: the published document opens with Research Mode on
      const away = family.questionId ? listPath(family.questionId) : `/doc/${family.firstDocumentId}`;
      window.location.assign(asking === 'publish' ? `/doc/${documentId}` : away);

      return;
    }
    setIsSaving(false);
    setAsking(null);
    setProblem(answer.error === NO_PARAGRAPH ? 'empty' : 'notSaved');
  };

  return (
    <>
      {place === 'editor' ? (
        <Link href={`/doc/${documentId}`} className={researchStyles.linkButton}>{t('researchMode.docs.preview')}</Link>
      ) : (
        <Link href={`/doc/${documentId}/admin/editor`} className={researchStyles.linkButton}>{t('researchMode.docs.editDraft')}</Link>
      )}
      <Button size="small" disabled={asking !== null} onClick={() => setAsking('publish')}>
        {t('researchMode.docs.publish')}
      </Button>
      <button type="button" className={researchStyles.linkButton} disabled={asking !== null} onClick={() => setAsking('delete')}>
        {t('researchMode.docs.deleteDraft')}
      </button>
      {problem && (
        <p role="alert" className={clsx(researchStyles.help, styles.draftConfirm)}>
          {t(problem === 'empty' ? 'researchMode.docs.publishEmpty' : 'researchMode.notSaved')}
        </p>
      )}
      {asking && !isSaving && (
        <div className={styles.draftConfirm}>
          <ConfirmKeys
            help={asking === 'publish' ? t('researchMode.docs.publishConfirm').replace('{first}', family.firstTitle ?? '') : undefined}
            yes={t(asking === 'publish' ? 'researchMode.docs.publishYes' : 'researchMode.confirmDelete')}
            onYes={() => void act()}
            onCancel={() => setAsking(null)}
          />
        </div>
      )}
      {isSaving && <p role="status" className={clsx(researchStyles.help, styles.draftConfirm)}>{t('Loading...')}</p>}
    </>
  );
}

interface DraftBarGateProps extends DraftBarProps {
  /** From the document as loaded: only then is the server asked. */
  isDraft: boolean;
}

/**
 * "Draft. Only you see it": on the editor and on the draft's own page. Whose
 * draft it is the server says, since only its author may read it.
 */
export default function DraftBar({ isDraft, ...rest }: DraftBarGateProps) {
  return isDraft ? <MyDraftBar {...rest} /> : null;
}

function MyDraftBar(props: DraftBarProps) {
  const { t } = useTranslation();
  const { family } = useFamily(familyOfDocumentPath(props.documentId));
  const isMine = family?.documents.some(({ documentId, isDraft, isMine: mine }) => documentId === props.documentId && isDraft && mine);
  if (!family || !isMine) return null;

  return (
    <div className={clsx(researchStyles.section, styles.draftBar)} role="region" aria-label={t('researchMode.docs.draft')}>
      <p>{t('researchMode.docs.draftPrivate')}</p>
      <DraftKeys {...props} family={family} />
    </div>
  );
}
