'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import clsx from 'clsx';
import type { PendingAnswer, PendingAnswerRefusalReason } from '@/lib/pendingAnswers/types';
import { noticeTitle, refusalMessage } from './answerMessages';
import styles from './AnswerNotices.module.scss';

type NoticeAction = 'choose' | 'edit' | 'retry';

export interface AnswerNoticeProps {
  answer: PendingAnswer;
  /** The notice is shown away from its own question, so it says which one it belongs to. */
  isFromAnotherPage: boolean;
  onChoose: (id: string) => void;
  onEdit: (id: string) => void;
  onRetry: (id: string) => void;
  onClose: (id: string) => void;
}

/** What the participant can do about a refusal; limit and closed questions can only be closed. */
const REFUSAL_ACTIONS: Record<PendingAnswerRefusalReason, NoticeAction | null> = {
  moderation: 'edit',
  minWords: 'edit',
  network: 'retry',
  limit: null,
  addDisabled: null,
};

const ACTION_LABEL_KEYS: Record<NoticeAction, string> = {
  choose: 'mc.pendingAnswer.choose',
  edit: 'Edit',
  retry: 'mc.pendingAnswer.tryAgain',
};

function mainActionOf(answer: PendingAnswer): NoticeAction | null {
  if (answer.status === 'needsChoice') return 'choose';

  return answer.refusal ? REFUSAL_ACTIONS[answer.refusal.reason] : null;
}

/** One pending answer that needs the participant: a choice to make or a refusal to read. */
export default function AnswerNotice({
  answer,
  isFromAnotherPage,
  onChoose,
  onEdit,
  onRetry,
  onClose,
}: AnswerNoticeProps) {
  const translator = useTranslation();
  const { t, tWithParams } = translator;
  const isRefused = answer.status === 'notAdded';
  const mainAction = mainActionOf(answer);
  const handlers: Record<NoticeAction, (id: string) => void> = {
    choose: onChoose,
    edit: onEdit,
    retry: onRetry,
  };
  const { questionNumber } = answer.question;

  return (
    <li className={clsx(styles.notice, isRefused && styles['notice--refused'])}>
      <div className={styles.notice__body}>
        {isFromAnotherPage && questionNumber !== undefined && (
          <span className={styles.notice__tag}>
            {tWithParams('mc.pendingAnswer.questionTag', { number: questionNumber })}
          </span>
        )}
        <p className={styles.notice__title}>{noticeTitle(answer, translator)}</p>
        {answer.refusal && (
          <p className={styles.notice__reason}>{refusalMessage(answer.refusal, translator)}</p>
        )}
        <p className={styles.notice__quote} dir="auto">
          {answer.text}
        </p>
      </div>
      <div className={styles.notice__actions}>
        {mainAction && (
          <button
            type="button"
            className={styles.notice__action}
            onClick={() => handlers[mainAction](answer.id)}
          >
            {t(ACTION_LABEL_KEYS[mainAction])}
          </button>
        )}
        {isRefused && (
          <button type="button" className={styles.notice__close} onClick={() => onClose(answer.id)}>
            {t('Close')}
          </button>
        )}
      </div>
    </li>
  );
}
