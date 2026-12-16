import { FC } from 'react';
import clsx from 'clsx';
import { EvaluationUI, Statement, StatementType } from '@freedi/shared-types';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { setParticipationMode } from '@/controllers/db/evaluation/setEvaluation';
import { setStatementSettingToDB } from '@/controllers/db/statementSettings/setStatementSettings';
import { setBallotScopeToDB } from '@/controllers/db/vote/setBallotScope';
import { BALLOT_SCOPE_OPTIONS, BallotScope, getBallotScope } from '@/helpers/ballot';
import { canParticipantsAddAnswers } from '../questionScreen/questionScreenLogic';
import { ALLOW_ADD_ANSWERS_KEYS } from '../settings/components/allowAddAnswers/AllowAddAnswersToggle';

interface ModeOption {
	value: EvaluationUI;
	label: string;
	hint: string;
}

const MODE_OPTIONS: ReadonlyArray<ModeOption> = [
	{
		value: EvaluationUI.suggestions,
		label: 'Card stacks',
		hint: 'Everyone scores each suggestion, one card at a time',
	},
	{
		value: EvaluationUI.voting,
		label: 'Voting',
		hint: 'Each person picks a single option',
	},
];

interface EvaluationModeRowsProps {
	statement: Statement;
}

/**
 * Top-of-panel rows of the Top Answers drawer: how the question is evaluated
 * (card stacks or voting) and, when voting, which answers the ballot lists and
 * whether participants can add more.
 * Writes the same fields as the advanced-settings EvaluationModeControls.
 */
const EvaluationModeRows: FC<EvaluationModeRowsProps> = ({ statement }) => {
	const { t } = useTranslation();

	if (statement.statementType !== StatementType.question) return null;

	const mode = statement.evaluationSettings?.evaluationUI ?? EvaluationUI.suggestions;
	const isVoting = mode === EvaluationUI.voting;
	const scope = getBallotScope(statement);
	const canAdd = canParticipantsAddAnswers(statement);

	function handleScopeChange(value: BallotScope): void {
		setBallotScopeToDB(statement, value).catch(() => {
			// Already logged with context in setBallotScopeToDB.
		});
	}

	function handleAddChange(newValue: boolean): void {
		ALLOW_ADD_ANSWERS_KEYS.forEach((property) =>
			setStatementSettingToDB({
				statement,
				property,
				newValue,
				settingsSection: 'statementSettings',
			}),
		);
	}

	return (
		<>
			<section className="admin-drawer__section">
				<span className="admin-drawer__section-title">{t('Evaluation method')}</span>
				<div className="admin-drawer__row">
					<div
						className="admin-drawer__segmented"
						role="radiogroup"
						aria-label={t('Evaluation method')}
					>
						{MODE_OPTIONS.map((option) => (
							<button
								key={option.value}
								type="button"
								role="radio"
								aria-checked={mode === option.value}
								title={t(option.hint)}
								className={clsx(
									'admin-drawer__segment',
									mode === option.value && 'admin-drawer__segment--active',
								)}
								onClick={() => setParticipationMode(statement, option.value)}
							>
								{t(option.label)}
							</button>
						))}
					</div>
				</div>
			</section>

			{isVoting && (
				<section className="admin-drawer__section">
					<span className="admin-drawer__section-title">{t('Options shown in voting')}</span>
					<div className="admin-drawer__row">
						<div
							className="admin-drawer__segmented"
							role="radiogroup"
							aria-label={t('Options shown in voting')}
						>
							{BALLOT_SCOPE_OPTIONS.map((option) => (
								<button
									key={option.value}
									type="button"
									role="radio"
									aria-checked={scope === option.value}
									title={t(option.hint)}
									className={clsx(
										'admin-drawer__segment',
										scope === option.value && 'admin-drawer__segment--active',
									)}
									onClick={() => handleScopeChange(option.value)}
								>
									{t(option.label)}
								</button>
							))}
						</div>
					</div>
					<div className="admin-drawer__row">
						<div className="admin-drawer__row-main">
							<span className="admin-drawer__row-label">{t('Participants can add answers')}</span>
							<button
								type="button"
								role="switch"
								aria-checked={canAdd}
								aria-label={t('Participants can add answers')}
								className={clsx('admin-drawer__toggle', canAdd && 'admin-drawer__toggle--on')}
								onClick={() => handleAddChange(!canAdd)}
							>
								<span className="admin-drawer__toggle-track" />
								<span className="admin-drawer__toggle-knob" />
							</button>
						</div>
						{canAdd && scope !== 'all' && (
							<p className="admin-drawer__row-help">{t('ballot.newAnswersJoin')}</p>
						)}
					</div>
				</section>
			)}
		</>
	);
};

export default EvaluationModeRows;
