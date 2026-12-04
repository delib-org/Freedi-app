'use client';

import { useEffect, useState } from 'react';
import { ResearchLink } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { documentQuestionOf, matchesFilter } from '@/lib/researchMode/view';
import ClaimComposer from './ClaimComposer';
import DocumentQuestion from './DocumentQuestion';
import Icon from './Icon';
import { useResearchMode } from './ResearchModeProvider';
import Slide, { isMotionWelcome, SLIDE_MS } from './Slide';
import styles from './ResearchMode.module.scss';

const FIRST_SHOWN = 3;

/** Above the first paragraph: what concerns the whole document. */
export default function DocumentQuestions() {
  const { t } = useTranslation();
  const { view, status, documentId, location, go, mayAct } = useResearchMode();
  const [isAsking, setIsAsking] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const openId = view ? documentQuestionOf(view, location.paragraph)?.itemId : undefined;
  const { wording, argument, part, question } = location;

  useEffect(() => {
    // An argument or a part shows itself
    if (!openId || argument || part || question) return;
    const isSmooth = isMotionWelcome();
    const timer = window.setTimeout(() => {
      const element = document.getElementById(wording ? `wording-${wording}` : `question-${openId}`);
      element?.scrollIntoView?.({ block: wording ? 'center' : 'nearest', behavior: isSmooth ? 'smooth' : 'auto' });
      if (document.activeElement === document.body) element?.focus({ preventScroll: true });
    }, isSmooth ? SLIDE_MS : 0);

    return () => window.clearTimeout(timer);
  }, [openId, wording, argument, part, question]);

  if (!view || status === 'off') return null;
  const show = location.show ?? 'all';
  const questions = [...view.documentQuestions]
    .sort((a, b) => b.createdAt - a.createdAt)
    .filter(({ itemId }) => show === 'all' || itemId === openId || matchesFilter(view, itemId, show));
  const shown = questions.filter(({ itemId }, index) => showAll || index < FIRST_SHOWN || itemId === openId);
  const canAsk = view.canPropose && show === 'all' && (view.writeBlock === null || view.writeBlock === 'signIn');
  if (questions.length === 0 && !canAsk) return null;

  return (
    <section className={styles.section} aria-labelledby="document-questions">
      <div className={styles.documentQuestions}>
        <h3 id="document-questions" className={styles.barTitle}>{t('researchMode.docQuestions')}</h3>
        {questions.length === 0 && <p className={styles.help}>{t('researchMode.noDocQuestions')}</p>}
        <ul className={styles.plain}>
          {shown.map((question) => (
            <DocumentQuestion key={question.itemId} question={question} />
          ))}
        </ul>
        {shown.length < questions.length && (
          <Button variant="ghost" className={styles.key} onClick={() => setShowAll(true)}>
            {t('researchMode.showMore').replace('{n}', String(questions.length - shown.length))}
          </Button>
        )}
        {canAsk && !isAsking && (
          <div className={styles.group}>
            <button type="button" className={`${styles.add} ${styles.questionKey}`} onClick={() => mayAct() && setIsAsking(true)}>
              <Icon name="hand" /> {t('researchMode.askDocument')}
            </button>
          </div>
        )}
        <Slide isOpen={isAsking}>
          {isAsking && (
            <ClaimComposer
              link={ResearchLink.question}
              parentId={documentId}
              onClose={(itemId) => {
                setIsAsking(false);
                if (itemId) go({ question: itemId });
              }}
            />
          )}
        </Slide>
      </div>
    </section>
  );
}
