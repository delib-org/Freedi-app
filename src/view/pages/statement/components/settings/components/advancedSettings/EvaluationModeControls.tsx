import { FC } from 'react';
import { EvaluationUI, Statement, StatementType } from '@freedi/shared-types';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { setParticipationMode } from '@/controllers/db/evaluation/setEvaluation';
import { setBallotScopeToDB } from '@/controllers/db/vote/setBallotScope';
import { BALLOT_SCOPE_OPTIONS, BallotScope, getBallotScope } from '@/helpers/ballot';
import { uxAnalytics } from '@/services/analytics';
import MultiSwitch from '@/view/components/switch/multiSwitch/MultiSwitch';
import { CONCEPT_ICONS } from '@/view/components/icons/conceptIcons';
import { BALLOT_ICONS } from '../../../topAnswers/answerSettingsOptions';
import styles from './EnhancedAdvancedSettings.module.scss';

interface EvaluationModeControlsProps {
	statement: Statement;
}

const RateIcon = CONCEPT_ICONS.rateAnswers;
const VoteIcon = CONCEPT_ICONS.voteForOne;

/**
 * How participants respond: rate answers (default) or vote for one, and which
 * answers the ballot lists (it can be set before voting opens). Writes the same
 * evaluationSettings.evaluationUI field as the Instant Settings switch.
 */
const EvaluationModeControls: FC<EvaluationModeControlsProps> = ({ statement }) => {
	const { t } = useTranslation();

	if (statement.statementType !== StatementType.question) return null;

	const mode = statement.evaluationSettings?.evaluationUI ?? EvaluationUI.suggestions;

	function handleModeChange(value: string) {
		setParticipationMode(statement, value as EvaluationUI);
	}

	function handleScopeChange(value: string) {
		uxAnalytics.settingChanged(statement.statementId, 'ballotScope', value);
		setBallotScopeToDB(statement, value as BallotScope).catch(() => {
			// Already logged with context in setBallotScopeToDB.
		});
	}

	return (
		<>
			<h4 className={styles.sectionTitle}>{t('How do participants respond?')}</h4>
			<MultiSwitch
				options={[
					{
						label: t('Rate ideas'),
						value: EvaluationUI.suggestions,
						icon: <RateIcon aria-hidden />,
						toolTip: t('Everyone scores each suggestion, one card at a time'),
					},
					{
						label: t('Vote for one'),
						value: EvaluationUI.voting,
						icon: <VoteIcon aria-hidden />,
						toolTip: t('Each person picks a single option'),
					},
				]}
				onClick={handleModeChange}
				currentValue={mode}
			/>
			<h4 className={styles.sectionTitle}>{t('Options shown in voting')}</h4>
			<MultiSwitch
				options={BALLOT_SCOPE_OPTIONS.map(({ value, label, hint }) => {
					const Icon = BALLOT_ICONS[value];

					return { value, label: t(label), icon: <Icon aria-hidden />, toolTip: t(hint) };
				})}
				onClick={handleScopeChange}
				currentValue={getBallotScope(statement)}
			/>
		</>
	);
};

export default EvaluationModeControls;
