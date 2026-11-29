'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import MultiSuggestionPreview from '@/components/question/MultiSuggestionPreview';
import SimilarSolutions from '@/components/question/SimilarSolutions';
import Modal from '@/components/shared/Modal';
import type { PendingAnswer } from '@/lib/pendingAnswers/types';
import type { SplitSuggestion } from '@/types/api';
import { noticeTitle } from './answerMessages';

export interface AnswerChoiceDialogProps {
  /** The answer whose choice is open; null renders nothing. */
  answer: PendingAnswer | null;
  /** Close without choosing: the notice stays. */
  onClose: () => void;
  onSplit: (id: string, pieces: SplitSuggestion[]) => void;
  onKeepAsOne: (id: string) => void;
  onMerge: (id: string, targetStatementId: string) => void;
  onAddAsNew: (id: string) => void;
  onEdit: (id: string) => void;
}

/**
 * The choice screen of a pending answer, opened in place from its notice:
 * split or keep as one, merge or add as new. It closes on any choice — the
 * saving goes on in the background.
 */
export default function AnswerChoiceDialog({
  answer,
  onClose,
  onSplit,
  onKeepAsOne,
  onMerge,
  onAddAsNew,
  onEdit,
}: AnswerChoiceDialogProps) {
  const translator = useTranslation();
  const choice = answer?.status === 'needsChoice' ? answer.choice : undefined;
  if (!answer || !choice) return null;

  const { id } = answer;

  return (
    <Modal isOpen onClose={onClose} title={noticeTitle(answer, translator)} closeLabel={translator.t('Close')}>
      {choice.type === 'split' ? (
        <MultiSuggestionPreview
          originalText={answer.text}
          suggestions={choice.pieces}
          onConfirm={(pieces) => onSplit(id, pieces)}
          onDismiss={() => onKeepAsOne(id)}
          onBack={() => onEdit(id)}
          isSubmitting={false}
        />
      ) : (
        <SimilarSolutions
          userSuggestion={answer.text}
          similarSolutions={choice.similarStatements}
          onSelect={(statementId) => (statementId ? onMerge(id, statementId) : onAddAsNew(id))}
          onMerge={(statementId) => onMerge(id, statementId)}
          onBack={() => onEdit(id)}
          suggestionMode={answer.settings.suggestionMode}
        />
      )}
    </Modal>
  );
}
