import { FC } from 'react';
import { EvaluationUI, Statement, StatementType } from '@freedi/shared-types';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { setParticipationMode, setRatingScale } from '@/controllers/db/evaluation/setEvaluation';
import { setStatementSettingToDB } from '@/controllers/db/statementSettings/setStatementSettings';
import { setBallotScopeToDB } from '@/controllers/db/vote/setBallotScope';
import { BALLOT_SCOPE_OPTIONS, BallotScope, getBallotScope } from '@/helpers/ballot';
import {
	ChoiceGroup,
	DrawerGroup,
	DrawerSetting,
	DrawerSwitch,
} from '@/view/components/atomic/molecules/AdminDrawer';
import { CONCEPT_ICONS } from '@/view/components/icons/conceptIcons';
import { canParticipantsAddAnswers } from '../questionScreen/questionScreenLogic';
import { ALLOW_ADD_ANSWERS_KEYS } from '../settings/components/allowAddAnswers/AllowAddAnswersToggle';
import {
	BALLOT_ICONS,
	MODE_OPTIONS,
	OTHER_MODE_KEYS,
	SCALE_OPTIONS,
	ScaleId,
	getScaleId,
} from './answerSettingsOptions';

interface RespondingGroupProps {
	statement: Statement;
}

/**
 * Group 1 of Answer settings: how participants respond. The mode, then what
 * that mode needs: the rating scale when people rate, the ballot and the add
 * switch when they vote. On a statement that is not a question only the
 * rating scale is offered.
 */
const RespondingGroup: FC<RespondingGroupProps> = ({ statement }) => {
	const { t } = useTranslation();
	const isQuestion = statement.statementType === StatementType.question;
	const mode = statement.evaluationSettings?.evaluationUI ?? EvaluationUI.suggestions;

	return (
		<DrawerGroup title={t('answerSettings.responding')} icon={CONCEPT_ICONS.responding}>
			{isQuestion && <ModeSetting statement={statement} mode={mode} />}
			{mode === EvaluationUI.suggestions && <ScaleSetting statement={statement} />}
			{isQuestion && mode === EvaluationUI.voting && <BallotSettings statement={statement} />}
		</DrawerGroup>
	);
};

export default RespondingGroup;

interface ModeSettingProps {
	statement: Statement;
	mode: EvaluationUI;
}

function ModeSetting({ statement, mode }: ModeSettingProps) {
	const { t } = useTranslation();
	const otherModeKey = OTHER_MODE_KEYS[mode];
	const offered = MODE_OPTIONS.some((option) => option.value === mode);

	return (
		<DrawerSetting label={t('How do participants respond?')}>
			{(labelId) => (
				<>
					<ChoiceGroup
						labelledBy={labelId}
						value={offered ? mode : null}
						onChange={(value) => setParticipationMode(statement, value)}
						choices={MODE_OPTIONS.map((option) => ({
							value: option.value,
							label: t(option.labelKey),
							icon: option.icon,
						}))}
					/>
					{otherModeKey && (
						<p className="admin-drawer__note">
							{t('answerSettings.now')} <strong>{t(otherModeKey)}</strong>
						</p>
					)}
					<p className="admin-drawer__row-help">
						{otherModeKey
							? t('Rating scale is set automatically for this mode')
							: t('This changes the main screen everyone sees')}
					</p>
				</>
			)}
		</DrawerSetting>
	);
}

function ScaleSetting({ statement }: { statement: Statement }) {
	const { t } = useTranslation();
	const settings = statement.statementSettings;
	const activeId = getScaleId(settings?.evaluationType, settings?.ratingMode);
	const effectKey = SCALE_OPTIONS.find((option) => option.value === activeId)?.effectKey;

	function handleChange(id: ScaleId): void {
		const option = SCALE_OPTIONS.find((candidate) => candidate.value === id);
		if (!option) return;
		// setRatingScale also refreshes the derived `enhancedEvaluation` flag.
		setRatingScale(statement, option.type);
		// Only the range scale has two face sets; other scales leave the
		// host's last face set in place for when they come back to it.
		if (option.ratingMode) {
			setStatementSettingToDB({
				statement,
				property: 'ratingMode',
				newValue: option.ratingMode,
				settingsSection: 'statementSettings',
			});
		}
	}

	return (
		<DrawerSetting label={t('Rating scale')} icon={CONCEPT_ICONS.ratingScale}>
			{(labelId) => (
				<>
					<ChoiceGroup
						labelledBy={labelId}
						value={activeId}
						onChange={handleChange}
						choices={SCALE_OPTIONS.map((option) => ({
							value: option.value,
							label: t(option.labelKey),
							icon: option.icon,
						}))}
					/>
					{effectKey && <p className="admin-drawer__row-help">{t(effectKey)}</p>}
				</>
			)}
		</DrawerSetting>
	);
}

function BallotSettings({ statement }: { statement: Statement }) {
	const { t } = useTranslation();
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
			<DrawerSetting label={t('Options shown in voting')} icon={CONCEPT_ICONS.ballot}>
				{(labelId) => (
					<ChoiceGroup
						labelledBy={labelId}
						value={scope}
						onChange={handleScopeChange}
						choices={BALLOT_SCOPE_OPTIONS.map((option) => ({
							value: option.value,
							label: t(option.label),
							icon: BALLOT_ICONS[option.value],
						}))}
					/>
				)}
			</DrawerSetting>
			<div className="admin-drawer__setting">
				<DrawerSwitch
					label={t('Participants can add answers')}
					icon={CONCEPT_ICONS.addAnswers}
					checked={canAdd}
					onChange={handleAddChange}
				/>
				{canAdd && scope !== 'all' && (
					<p className="admin-drawer__row-help">{t('ballot.newAnswersJoin')}</p>
				)}
			</div>
		</>
	);
}
