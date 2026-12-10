'use client';

import { useState } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import LoginModal from '@/components/shared/LoginModal';
import Modal from '@/components/shared/Modal';
import PrivateDocumentNotice from '@/components/document/PrivateDocumentNotice';
import { useUser } from '@/hooks/useUser';
import { familyOfQuestionPath } from '@/lib/researchMode/documentsClient';
import type { FamilyView } from '@/types/documentFamily';
import DocumentCards from './DocumentCards';
import SuggestDocumentDialog from './SuggestDocumentDialog';
import { useFamily } from './useFamily';
import HintLayer from '../HintLayer';
import MainAppLink from './MainAppLink';
import Icon from '../Icon';
import researchStyles from '../ResearchMode.module.scss';
import styles from './Documents.module.scss';

/** The published document the reader came from, or the first one. */
function homeOf(family: FamilyView, fromId: string | undefined) {
  const published = family.documents.filter(({ isDraft }) => !isDraft);

  return (
    published.find(({ documentId }) => documentId === fromId) ??
    published.find(({ documentId }) => documentId === family.firstDocumentId) ??
    published[0]
  );
}

interface DocumentsPageProps {
  questionId: string;
  fromId?: string;
}

/** All the documents that answer one question: compare and evaluate them. */
export default function DocumentsPage({ questionId, fromId }: DocumentsPageProps) {
  const { t } = useTranslation();
  const user = useUser();
  const { family, status, reload } = useFamily(familyOfQuestionPath(questionId));
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const isGuest = !user || user.isAnonymous;

  if (status === 'missing') notFound();
  if (status === 'signIn') return <PrivateDocumentNotice showLoginPrompt />;
  if (status === 'denied') return <PrivateDocumentNotice />;

  const home = family ? homeOf(family, fromId) : undefined;
  const suggest = (): void => {
    if (isGuest) setIsSigningIn(true);
    else setIsSuggesting(true);
  };

  return (
    <main className={clsx(researchStyles.section, styles.page)}>
      {status === 'loading' && <p role="status" className={researchStyles.help}>{t('Loading...')}</p>}
      {status === 'failed' && (
        <div role="alert" className={researchStyles.plain}>
          <p>{t('researchMode.docs.loadFailed')}</p>
          <Button variant="secondary" onClick={() => void reload()}>{t('researchMode.docs.retry')}</Button>
        </div>
      )}
      {status === 'ready' && family && (
        <>
          <header className={styles.pageHead}>
            <div className={styles.pageLinks}>
              {home && (
                <Link href={`/doc/${home.documentId}`} className={researchStyles.linkButton}>
                  <Icon name="back" className={styles.backArrow} />
                  {t('researchMode.docs.backTo').replace('{title}', home.title)}
                </Link>
              )}
              {family.questionId && <MainAppLink statementId={family.questionId} what="question" />}
            </div>
            <h1 dir="auto">
              <span className={researchStyles.visuallyHidden}>{t('researchMode.docs.question')}: </span>
              {family.questionText ?? family.firstTitle}
            </h1>
            {home && (isGuest || family.mayWrite) && (
              <Button aria-haspopup="dialog" onClick={suggest}>
                {t('researchMode.docs.suggest')}
              </Button>
            )}
          </header>
          <DocumentCards
            family={family}
            fromId={fromId}
            isGuest={isGuest}
            onSignIn={() => setIsSigningIn(true)}
            onChanged={() => void reload()}
          />
          {isSuggesting && home && <SuggestDocumentDialog documentId={home.documentId} onClose={() => setIsSuggesting(false)} />}
        </>
      )}
      <HintLayer />
      {isSigningIn && (
        <Modal title={t('Sign In Required')} onClose={() => setIsSigningIn(false)}>
          {/* Reloads this address, so the reader lands back on the list */}
          <LoginModal onClose={() => setIsSigningIn(false)} hideGuestOption />
        </Modal>
      )}
    </main>
  );
}
