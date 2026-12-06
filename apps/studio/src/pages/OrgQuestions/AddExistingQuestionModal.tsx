import { useMemo, useRef, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button, Input } from '@/components/atomic/atoms';
import {
	ActivityFinder,
	choiceKey,
	type FinderChoice,
} from '@/components/atomic/molecules/ActivityFinder';
import { linkOrgStatement, recomputeQuestionProgress } from '@/db/orgFunctions';
import { callableMessage } from '../_shared/callableErrors';
import { logError } from '@/utils/logError';
import SimpleModal from '../_shared/SimpleModal';
import styles from './OrgQuestions.module.scss';

interface AddExistingQuestionModalProps {
	organizationId: string;
	userId: string;
	/** Questions already on this board — owned or linked — hidden from the list. */
	alreadyOnBoard: ReadonlySet<string>;
	onClose: () => void;
	onLinked: (statementId: string) => void;
}

/** This modal links questions and surveys; a Tables registration is a stage's business. */
const KINDS: readonly FinderChoice['kind'][] = ['statement', 'survey'];

/**
 * Adds a question or survey that already exists to this organization's board.
 *
 * The search box, the pasted-link rows and the list are the ActivityFinder;
 * this modal adds the board name and the link call. The server decides whether
 * the organization may have what was chosen.
 */
export default function AddExistingQuestionModal({
	organizationId,
	userId,
	alreadyOnBoard,
	onClose,
	onLinked,
}: AddExistingQuestionModalProps) {
	const { t } = useTranslation();
	const searchRef = useRef<HTMLDivElement>(null);
	const [choice, setChoice] = useState<FinderChoice | null>(null);
	const [label, setLabel] = useState('');
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState('');

	const selectedKeys = useMemo(() => new Set(choice ? [choiceKey(choice)] : []), [choice]);

	const handleChoose = (next: FinderChoice) => {
		setChoice(next);
		setLabel(next.kind === 'statement' ? next.title : '');
		setError('');
	};

	const handleAdd = async () => {
		if (!choice || submitting || choice.kind === 'tableAssignment') return;
		setSubmitting(true);
		setError('');
		try {
			const trimmed = label.trim();
			// Same as the question's own title → no board name worth storing.
			const boardName =
				choice.kind === 'statement' && trimmed === choice.title ? undefined : trimmed || undefined;
			const { statementId, questionIds } = await linkOrgStatement({
				organizationId,
				...(choice.kind === 'survey'
					? { surveyId: choice.surveyId }
					: { statementId: choice.statementId }),
				label: boardName,
			});
			// A question that predates Studio has no participation counters, and a
			// freshly seeded record reads as a truthful-looking 0 for a question
			// that already has answers. Rebuild it from the source collections —
			// non-blocking, because the board is useful before the numbers land.
			// `questionIds` is absent if an older deployment of the callable answers
			// during a rollout; the link itself still succeeded, so fall back
			// rather than throwing on the way to onLinked.
			(questionIds ?? [statementId]).forEach((id) => {
				recomputeQuestionProgress({ statementId: id }).catch((err) => {
					logError(err, {
						operation: 'AddExistingQuestionModal.recomputeProgress',
						statementId: id,
					});
				});
			});
			onLinked(statementId);
		} catch (err) {
			logError(err, {
				operation: 'AddExistingQuestionModal.link',
				organizationId,
				metadata: { ref: choiceKey(choice) },
			});
			setError(callableMessage(err, t('Could not add the question. Please try again.')));
			setSubmitting(false);
		}
	};

	return (
		<SimpleModal
			title={t('Add an existing question')}
			onClose={onClose}
			busy={submitting}
			size="medium"
			initialFocusRef={searchRef}
			footer={
				<>
					<Button text={t('Cancel')} variant="secondary" disabled={submitting} onClick={onClose} />
					<Button
						text={t('Add to organization')}
						variant="primary"
						disabled={!choice || submitting}
						loading={submitting}
						onClick={handleAdd}
					/>
				</>
			}
		>
			<div className={styles.form}>
				<div ref={searchRef} tabIndex={-1} className={styles.field}>
					<ActivityFinder
						userId={userId}
						hiddenIds={alreadyOnBoard}
						selectedKeys={selectedKeys}
						onToggle={handleChoose}
						disabled={submitting}
						kinds={KINDS}
					/>
				</div>

				{choice && (
					<Input
						label={t('Name it on this board')}
						value={label}
						onChange={setLabel}
						placeholder={choice.kind === 'survey' ? t("The survey's own title") : undefined}
						helperText={t('Only this organization sees this name. Participants keep the original.')}
						fullWidth
						disabled={submitting}
					/>
				)}

				{error && (
					<p className={styles.error} role="alert">
						{error}
					</p>
				)}
			</div>
		</SimpleModal>
	);
}
