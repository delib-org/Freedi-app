'use client';

import { useRef, useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { leadingAnswer, orderWordings, shortText, wordingsOf } from '@/lib/researchMode/view';
import type { DocumentItemView, WordingView } from '@/lib/researchMode/viewTypes';
import { useAuthorName } from './AuthorName';
import ConfirmKeys from './ConfirmKeys';
import FocusedArgument from './FocusedArgument';
import Icon from './Icon';
import IconButton from './IconButton';
import { useResearchMode } from './ResearchModeProvider';
import Slide from './Slide';
import { useCloseOutside } from './useCloseOutside';
import { useSeenOrder } from './useSeenOrder';
import WordingCard from './WordingCard';
import WordingComposer from './WordingComposer';
import styles from './ResearchMode.module.scss';

const FIRST_SHOWN = 5;

/** A question about the whole document, with its answers side by side. */
export default function DocumentQuestion({ question }: { question: DocumentItemView }) {
  const { t } = useTranslation();
  const authorName = useAuthorName();
  const { view, location, go, write, mayAct } = useResearchMode();
  const [mode, setMode] = useState<'answer' | 'delete' | null>(null);
  const [improving, setImproving] = useState<WordingView | null>(null);
  const [showAll, setShowAll] = useState(false);
  const sectionRef = useRef<HTMLLIElement>(null);
  const { itemId, text } = question;
  const isOpen = location.paragraph === itemId;
  const answers = view ? wordingsOf(view, itemId) : [];
  const ordered = useSeenOrder(isOpen ? 'open' : 'closed', orderWordings(answers, 'score'), ({ wordingId }) => wordingId);
  const leader = view ? leadingAnswer(view, itemId) : undefined;
  const mayWrite = view?.writeBlock === null;
  const canAnswer = view?.canPropose === true && (mayWrite || view.writeBlock === 'signIn');
  const canDelete = mayWrite && (view?.isAdmin === true || (question.isMine && answers.length === 0));
  const shown = ordered.filter(({ wordingId }, index) => showAll || index < FIRST_SHOWN || wordingId === location.wording);
  const base = { show: location.show, paragraph: itemId };
  const close = (): void => go({ show: location.show });
  useCloseOutside(sectionRef, isOpen, location, close);

  return (
    <li
      ref={sectionRef}
      id={`question-${itemId}`}
      data-sentence=""
      tabIndex={-1}
      className={clsx(styles.asked, styles.documentQuestion)}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !isOpen) return;
        go(location.argument ? { ...base, wording: location.wording } : location.wording ? base : { show: location.show });
      }}
    >
      <span className={styles.sign} role="img" aria-label={t('researchMode.question')}>
        <Icon name="hand" />
      </span>
      <span className={styles.name} dir="auto">{authorName(question)}</span>
      <p className={styles.argumentText} dir="auto">{text}</p>
      {!isOpen && leader && (
        <p className={styles.leader} dir="auto">
          <Icon name="crown" className={styles.small} />{' '}
          {t('researchMode.leadingAnswer').replace('{answer}', () => shortText(leader.text))}
        </p>
      )}
      {answers.length === 0 && <p className={styles.help}>{t('researchMode.noAnswers')}</p>}
      <div className={styles.group}>
        {answers.length > 0 && (
          <button type="button" className={styles.opener} aria-expanded={isOpen} onClick={() => (isOpen ? close() : go(base))}>
            <Icon name="layers" /> {t('researchMode.answerList').replace('{n}', String(answers.length))}
            <Icon name="chevron" className={styles.chevron} />
          </button>
        )}
        {canAnswer && mode !== 'answer' && (
          <button type="button" className={styles.add} onClick={() => mayAct() && setMode('answer')}>
            <Icon name="pencil" /> {t('researchMode.suggestAnswer')}
          </button>
        )}
        {canDelete && mode === null && <IconButton icon="trash" label={t('Delete')} onClick={() => setMode('delete')} />}
      </div>
      {mode === 'delete' && (
        <ConfirmKeys
          yes={answers.length > 0 ? t('researchMode.deleteWithAnswers').replace('{n}', String(answers.length)) : t('researchMode.confirmDelete')}
          onYes={() => void write(`/api/research/arguments/${itemId}`, 'DELETE')}
          onCancel={() => setMode(null)}
        />
      )}
      <Slide isOpen={mode === 'answer'}>
        {mode === 'answer' && (
          <WordingComposer
            question={question}
            onClose={(newId) => {
              setMode(null);
              if (newId) go({ ...base, wording: newId });
            }}
          />
        )}
      </Slide>
      <Slide isOpen={isOpen && answers.length > 0}>
        <div className={styles.answers}>
          {location.argument ? (
            <FocusedArgument key={location.argument} argumentId={location.argument} />
          ) : (
            <>
              <ul className={styles.plain}>
                {shown.map((answer) => (
                  <WordingCard
                    key={answer.wordingId}
                    wording={answer}
                    current={undefined}
                    siblings={answers}
                    isOpen={location.wording === answer.wordingId}
                    onImprove={setImproving}
                    composer={
                      improving?.wordingId === answer.wordingId ? (
                        <WordingComposer
                          base={answer}
                          onClose={(newId) => {
                            setImproving(null);
                            if (newId) go({ ...base, wording: newId });
                          }}
                        />
                      ) : undefined
                    }
                  />
                ))}
              </ul>
              {shown.length < ordered.length && (
                <Button variant="ghost" className={styles.key} onClick={() => setShowAll(true)}>
                  {t('researchMode.showMore').replace('{n}', String(ordered.length - shown.length))}
                </Button>
              )}
            </>
          )}
        </div>
      </Slide>
    </li>
  );
}
