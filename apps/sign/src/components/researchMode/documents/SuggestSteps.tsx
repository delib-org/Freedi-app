'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { AT_LIMIT, QUESTION_TAKEN, suggestDocument } from '@/lib/researchMode/documentsClient';
import type { DocumentStart, FamilyView } from '@/types/documentFamily';
import LimitNotice from './LimitNotice';
import { useQuestionDraft } from './useQuestionDraft';
import researchStyles from '../ResearchMode.module.scss';
import styles from './Documents.module.scss';

type Step = 'question' | 'title' | 'start';
type Notice = 'questionTaken' | 'notSaved' | null;

interface SuggestStepsProps {
  /** The document the reader suggests from: its text is the copy. */
  documentId: string;
  family: FamilyView;
  reload: () => Promise<void>;
}

/** The question (only while it has no words), the title, how to start; then the editor. */
export default function SuggestSteps({ documentId, family, reload }: SuggestStepsProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [question, setQuestion] = useState('');
  const [title, setTitle] = useState('');
  const [start, setStart] = useState<DocumentStart>('copy');
  const [stepIndex, setStepIndex] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [isAtLimit, setIsAtLimit] = useState(false);

  const needsQuestion = family.questionState !== 'ready';
  const isOpen = family.left > 0 && !isAtLimit;
  const fallback = family.documents.find((document) => document.documentId === documentId)?.title ?? family.firstTitle;
  const draft = useQuestionDraft(documentId, needsQuestion && isOpen, (text, hasFailed) =>
    setQuestion((typed) => (typed.trim() ? typed : hasFailed ? fallback : text))
  );

  if (!isOpen) return <LimitNotice family={family} fromId={documentId} />;

  const steps: Step[] = needsQuestion ? ['question', 'title', 'start'] : ['title', 'start'];
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const isLast = step === 'start';
  const isFilled = step === 'question' ? question.trim() !== '' : step === 'title' ? title.trim() !== '' : true;

  const create = async (): Promise<void> => {
    setIsSaving(true);
    setNotice(null);
    const answer = await suggestDocument(documentId, {
      title: title.trim(),
      start,
      ...(needsQuestion && { question: question.trim() }),
    });
    if (answer.ok) {
      router.push(`/doc/${answer.value.documentId}/admin/editor`);

      return;
    }
    setIsSaving(false);
    if (answer.error === AT_LIMIT) {
      setIsAtLimit(true);
    } else if (answer.error === QUESTION_TAKEN) {
      // Their sentence stands; mine is not kept
      setNotice('questionTaken');
      setStepIndex(0);
      await reload();
    } else {
      setNotice('notSaved');
    }
  };

  const submit = (event: React.FormEvent): void => {
    event.preventDefault();
    if (!isFilled || isSaving) return;
    if (isLast) void create();
    else setStepIndex(stepIndex + 1);
  };

  return (
    <form className={styles.steps} onSubmit={submit} noValidate>
      {notice === 'questionTaken' && <p role="status" className={researchStyles.help}>{t('researchMode.docs.questionTaken')}</p>}
      {!needsQuestion && family.questionText && (
        <p className={styles.asked} dir="auto">
          <span className={researchStyles.visuallyHidden}>{t('researchMode.docs.question')}: </span>
          {family.questionText}
        </p>
      )}
      {step === 'question' && (
        <label className={styles.field}>
          {t('researchMode.docs.wordQuestion')}
          <span className={researchStyles.help}>{t('researchMode.docs.wordQuestionHelp')}</span>
          <textarea dir="auto" rows={3} value={question} autoFocus onChange={(event) => setQuestion(event.target.value)} />
        </label>
      )}
      {step === 'question' && draft === 'writing' && <p role="status" className={researchStyles.help}>{t('researchMode.docs.drafting')}</p>}
      {step === 'question' && draft === 'failed' && <p role="status" className={researchStyles.help}>{t('researchMode.docs.draftFailed')}</p>}
      {step === 'title' && (
        <label className={styles.field}>
          {t('researchMode.docs.title')}
          <input dir="auto" value={title} autoFocus onChange={(event) => setTitle(event.target.value)} />
        </label>
      )}
      {step === 'start' && (
        <fieldset className={styles.choices}>
          <legend>{t('researchMode.docs.start')}</legend>
          {(['copy', 'empty'] as const).map((choice) => (
            <label key={choice} className={styles.choice}>
              <input
                type="radio"
                name="start"
                value={choice}
                checked={start === choice}
                autoFocus={start === choice}
                onChange={() => setStart(choice)}
              />
              {t(choice === 'copy' ? 'researchMode.docs.startCopy' : 'researchMode.docs.startEmpty')}
              {choice === 'copy' && <small>{t('researchMode.docs.startCopyHelp')}</small>}
            </label>
          ))}
        </fieldset>
      )}
      {notice === 'notSaved' && <p role="alert" className={researchStyles.help}>{t('researchMode.notSaved')}</p>}
      <div className={styles.actions}>
        <Button type="submit" disabled={!isFilled} loading={isSaving}>
          {t(isLast ? 'researchMode.docs.create' : 'researchMode.docs.continue')}
        </Button>
        {stepIndex > 0 && (
          <Button variant="ghost" disabled={isSaving} onClick={() => setStepIndex(Math.min(stepIndex, steps.length - 1) - 1)}>
            {t('researchMode.docs.back')}
          </Button>
        )}
      </div>
    </form>
  );
}
