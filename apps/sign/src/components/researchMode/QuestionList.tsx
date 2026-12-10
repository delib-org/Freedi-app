'use client';

import { useState } from 'react';
import { DialogicType } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import Button from '@/components/shared/Button';
import { allWordings, findArgument, isOpenQuestion, questionsOn, shortText } from '@/lib/researchMode/view';
import type { ArgumentView, QuestionView, WordingView } from '@/lib/researchMode/viewTypes';
import AnswerComposer from './AnswerComposer';
import { useAuthorName } from './AuthorName';
import ConfirmKeys from './ConfirmKeys';
import Icon from './Icon';
import { useResearchMode } from './ResearchModeProvider';
import Slide from './Slide';
import styles from './ResearchMode.module.scss';

const FIRST_SHOWN = 3;

interface QuestionItemProps {
  question: QuestionView;
  wording: WordingView;
  argument?: ArgumentView;
}

function QuestionItem({ question, wording, argument }: QuestionItemProps) {
  const { t } = useTranslation();
  const authorName = useAuthorName();
  const { view, location, go, write, mayAct } = useResearchMode();
  const [mode, setMode] = useState<'answer' | 'critique' | 'delete' | null>(null);
  const { questionId, parentId, text, answerIds } = question;
  const isOpen = isOpenQuestion(question);
  const isLive = wording.replacedAt === null && argument?.isDeleted !== true;
  const mayWrite = view?.writeBlock === null;
  const canAnswer = isLive && (argument ? mayWrite && argument.isMine : view?.canPropose === true && (mayWrite || view.writeBlock === 'signIn'));
  const canTurn = isLive && mayWrite && question.isMine && isOpen;
  const canDelete = mayWrite && (view?.isAdmin === true || canTurn);

  const openAnswer = (answerId: string): void =>
    go(argument ? { show: location.show, argument: answerId } : { show: location.show, wording: answerId });
  const answerText = (answerId: string): string => {
    if (!view) return '';
    const found = argument
      ? findArgument(view, answerId)?.argument.text
      : allWordings(view).find(({ wordingId }) => wordingId === answerId)?.text;

    return shortText(found ?? '');
  };
  const turn = async (): Promise<void> => {
    const body = { parentId, text, dialecticType: DialogicType.critique, fromQuestion: questionId };
    const { ok, id } = await write('/api/research/arguments', 'POST', body);
    setMode(null);
    if (ok && id) go({ show: location.show, argument: id });
  };

  return (
    <li id={`question-${questionId}`} tabIndex={-1} className={styles.asked}>
      <span className={styles.sign} role="img" aria-label={t('researchMode.question')}>
        <Icon name="hand" />
      </span>
      <span className={styles.name} dir="auto">{authorName(question)}</span>
      <p className={styles.argumentText} dir="auto">{text}</p>
      {answerIds.length > 0 && (
        <ul className={styles.plain} aria-label={t('researchMode.answerList').replace('{n}', String(answerIds.length))}>
          {answerIds.map((answerId) => (
            <li key={answerId}>
              <button type="button" className={styles.linkButton} onClick={() => openAnswer(answerId)}>
                <Icon name="branch" /> <span dir="auto">{answerText(answerId)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.group}>
        {canAnswer && mode !== 'answer' && (
          <button type="button" className={styles.chip} onClick={() => mayAct() && setMode('answer')}>
            {t('researchMode.answer')}
          </button>
        )}
        {isOpen && argument && !canAnswer && isLive && <span className={styles.help}>{t('researchMode.onlyAuthorAnswers')}</span>}
        {canTurn && mode === null && (
          <button type="button" className={styles.chip} onClick={() => setMode('critique')}>
            {t('researchMode.toCritique')}
          </button>
        )}
        {canDelete && mode === null && (
          <button type="button" className={styles.chip} onClick={() => setMode('delete')}>
            {t('Delete')}
          </button>
        )}
      </div>
      {mode === 'critique' && (
        <ConfirmKeys
          help={t('researchMode.toCritiqueHelp')}
          yes={t('researchMode.toCritiqueYes')}
          onYes={() => void turn()}
          onCancel={() => setMode(null)}
        />
      )}
      {mode === 'delete' && (
        <ConfirmKeys
          yes={t('researchMode.confirmDelete')}
          onYes={() => void write(`/api/research/arguments/${questionId}`, 'DELETE')}
          onCancel={() => setMode(null)}
        />
      )}
      <Slide isOpen={mode === 'answer'}>
        {mode === 'answer' && (
          <AnswerComposer
            question={question}
            wording={wording}
            argument={argument}
            onClose={(newId) => {
              setMode(null);
              if (newId) openAnswer(newId);
            }}
          />
        )}
      </Slide>
    </li>
  );
}

/** Unanswered first; an answered one leads to the sentences that answer it. */
export default function QuestionList({ wording, argument }: { wording: WordingView; argument?: ArgumentView }) {
  const { t } = useTranslation();
  const { location } = useResearchMode();
  const [showAll, setShowAll] = useState(false);
  const questions = questionsOn(wording, argument?.argumentId ?? wording.wordingId);
  // One that a link points at is never behind "show more"
  const shown = questions.filter(
    ({ questionId }, index) => showAll || index < FIRST_SHOWN || questionId === location.question
  );
  if (questions.length === 0) return null;

  return (
    <>
      <ul className={styles.plain} aria-label={t('researchMode.questions')}>
        {shown.map((question) => (
          <QuestionItem key={question.questionId} question={question} wording={wording} argument={argument} />
        ))}
      </ul>
      {shown.length < questions.length && (
        <Button variant="ghost" className={styles.key} onClick={() => setShowAll(true)}>
          {t('researchMode.showMore').replace('{n}', String(questions.length - shown.length))}
        </Button>
      )}
    </>
  );
}
