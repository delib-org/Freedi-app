/**
 * The words a participant reads about a pending answer. One place, so the
 * notice, the toast and the edit modal cannot drift apart.
 * Labels: docs/ia/mc-background-idea-submit.md, section 3.
 */

import type {
  PendingAnswer,
  PendingAnswerRefusal,
  PendingAnswerResult,
} from '@/lib/pendingAnswers/types';

export interface Translator {
  t: (key: string) => string;
  tWithParams: (key: string, params: Record<string, string | number>) => string;
}

export function resultMessage(result: PendingAnswerResult, { t, tWithParams }: Translator): string {
  switch (result.kind) {
    case 'merged':
      return t('mc.pendingAnswer.merged');
    case 'addedMany':
      return tWithParams('mc.pendingAnswer.addedMany', { count: result.count });
    case 'addedSome':
      return tWithParams('mc.pendingAnswer.addedSome', { added: result.added, total: result.total });
    default:
      return t('mc.pendingAnswer.added');
  }
}

export function refusalMessage(refusal: PendingAnswerRefusal, { t, tWithParams }: Translator): string {
  switch (refusal.reason) {
    case 'moderation':
      return t(refusal.messageKey);
    case 'minWords':
      return tWithParams('mc.pendingAnswer.reasonMinWords', { count: refusal.count });
    case 'limit':
      return t('mc.pendingAnswer.reasonLimit');
    case 'addDisabled':
      return t('mc.pendingAnswer.reasonAddDisabled');
    default:
      return t('mc.pendingAnswer.reasonNetwork');
  }
}

/** Title of the notice for an answer that needs the participant. */
export function noticeTitle(answer: PendingAnswer, { t, tWithParams }: Translator): string {
  if (answer.status === 'notAdded') return t('mc.pendingAnswer.notAdded');
  if (answer.choice?.type === 'split') {
    return tWithParams('mc.pendingAnswer.splitTitle', { count: answer.choice.pieces.length });
  }

  return t('mc.pendingAnswer.similarTitle');
}

/** The quiet line: one wording for checking and saving, so the participant never sees two phases. */
export function quietLine(inProgressCount: number, { t, tWithParams }: Translator): string {
  return inProgressCount === 1
    ? t('mc.pendingAnswer.checking')
    : tWithParams('mc.pendingAnswer.checkingMany', { count: inProgressCount });
}
