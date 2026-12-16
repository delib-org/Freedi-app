import { FC, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { ChevronDown, ChevronUp, Eye, EyeOff, Merge, Sparkles } from 'lucide-react';
import { Statement } from '@freedi/shared-types';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { toggleStatementHide } from '@/controllers/db/statements/statementVisibility';
import { setStatement } from '@/redux/statements/statementsSlice';
import { standaloneAnswers } from '@/helpers/ballot';
import IntegrateSuggestionsModal from '@/view/components/integrateSuggestions/IntegrateSuggestionsModal';
import { isQuestionResultsOff } from '../questionScreen/canSeeScore';
import { CombineOutcome, useCombineAnswers } from './useCombineAnswers';
import styles from './HostHubSheet.module.scss';

const MIN_ANSWERS_TO_COMBINE = 2;

const OUTCOME_LABELS: Readonly<Record<CombineOutcome, string>> = {
	done: 'ballot.combineDone',
	failed: 'ballot.combineFailed',
};

interface BallotEditorProps {
	statement: Statement;
	ballot: Statement[];
	/** Everything loaded under the question, hidden answers included. */
	loaded: Statement[];
	onStatus: (message: string) => void;
}

/** Clears duplicates off the ballot: combine similar answers with AI, or hide and combine by hand. */
const BallotEditor: FC<BallotEditorProps> = ({ statement, ballot, loaded, onStatus }) => {
	const { t } = useTranslation();
	const dispatch = useDispatch();
	const [isListOpen, setIsListOpen] = useState(false);
	const [combiningId, setCombiningId] = useState<string | null>(null);
	const [savingId, setSavingId] = useState<string | null>(null);

	const combinable = ballot.filter((answer) => !answer.isCluster);
	const combine = useCombineAnswers(statement.statementId, combinable);

	const rows = useMemo(() => {
		const hidden = standaloneAnswers(loaded).filter((answer) => answer.hide);

		return [...ballot, ...hidden];
	}, [ballot, loaded]);

	async function toggleHide(answer: Statement) {
		setSavingId(answer.statementId);
		const hide = await toggleStatementHide(answer.statementId);
		setSavingId(null);
		if (hide === undefined) {
			onStatus(t('Could not save. Please try again.'));

			return;
		}
		dispatch(setStatement({ ...answer, hide }));
		onStatus(t('Saved'));
	}

	const ListChevron = isListOpen ? ChevronUp : ChevronDown;

	return (
		<>
			<button
				type="button"
				className={styles.hub__ballotAction}
				disabled={combine.isRunning || combinable.length < MIN_ANSWERS_TO_COMBINE}
				onClick={combine.start}
				data-testid="ballot-combine-all"
			>
				<Sparkles size={16} aria-hidden="true" />
				{t('ballot.combineAll')}
			</button>
			<p className={styles.hub__ballotNote} role="status">
				{combine.isRunning
					? t('ballot.combining')
							.replace('{done}', String(combine.checked))
							.replace('{total}', String(combine.total))
					: t(combine.outcome ? OUTCOME_LABELS[combine.outcome] : 'ballot.combineAllHint')}
			</p>

			<button
				type="button"
				className={styles.hub__ballotAction}
				aria-expanded={isListOpen}
				onClick={() => setIsListOpen((open) => !open)}
				data-testid="ballot-edit-list"
			>
				<ListChevron size={16} aria-hidden="true" />
				{t('ballot.editList')}
			</button>

			{isListOpen && (
				<>
					<p className={styles.hub__ballotNote}>{t('ballot.hideNote')}</p>
					<ul className={styles.hub__ballotList}>
						{rows.map((answer) => {
							const HideIcon = answer.hide ? Eye : EyeOff;
							const hideLabel = t(answer.hide ? 'ballot.showAnswer' : 'ballot.hideAnswer').replace(
								'{answer}',
								answer.statement,
							);

							return (
								<li
									key={answer.statementId}
									className={`${styles.hub__ballotItem} ${answer.hide ? styles['hub__ballotItem--hidden'] : ''}`}
								>
									<span className={styles.hub__ballotItemText}>{answer.statement}</span>
									{!answer.hide && (
										<button
											type="button"
											className={styles.hub__ballotIcon}
											aria-label={t('ballot.combineAnswer').replace('{answer}', answer.statement)}
											title={t('ballot.combineAll')}
											onClick={() => setCombiningId(answer.statementId)}
										>
											<Merge size={18} aria-hidden="true" />
										</button>
									)}
									<button
										type="button"
										className={styles.hub__ballotIcon}
										aria-label={hideLabel}
										title={t(answer.hide ? 'Show' : 'Hide')}
										disabled={savingId === answer.statementId}
										onClick={() => toggleHide(answer)}
									>
										<HideIcon size={18} aria-hidden="true" />
									</button>
								</li>
							);
						})}
					</ul>
				</>
			)}

			{combiningId && (
				<IntegrateSuggestionsModal
					sourceStatementId={combiningId}
					parentStatementId={statement.statementId}
					showScores={!isQuestionResultsOff(statement, Date.now())}
					onClose={() => setCombiningId(null)}
					onSuccess={() => setCombiningId(null)}
				/>
			)}
		</>
	);
};

export default BallotEditor;
