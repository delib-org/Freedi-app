import { FC } from 'react';
import { QuestionNotifyLevel } from '@freedi/shared-types';
import Checkbox from '@/view/components/atomic/atoms/Checkbox/Checkbox';
import { AnswerNotifyKey } from '@/controllers/db/subscriptions/answerNotifyChoices';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import styles from './notificationPreferences.module.scss';

const LEVELS = [
	QuestionNotifyLevel.everything,
	QuestionNotifyLevel.normal,
	QuestionNotifyLevel.quiet,
] as const;

interface QuestionLevelChoiceProps {
	/** Undefined when the person has not chosen a level on this question. */
	level: QuestionNotifyLevel | undefined;
	newAnswers: boolean;
	repliesToMine: boolean;
	onLevel: (level: QuestionNotifyLevel) => void;
	onTick: (key: AnswerNotifyKey, value: boolean) => void;
}

/** "What to notify me about": three levels, and under Normal its two ticks. */
const QuestionLevelChoice: FC<QuestionLevelChoiceProps> = ({
	level,
	newAnswers,
	repliesToMine,
	onLevel,
	onTick,
}) => {
	const { t } = useTranslation();

	return (
		<fieldset className={styles.section} data-testid="question-level-choice">
			<legend className={styles.sectionTitle}>{t('What to notify me about')}</legend>
			{!level && <p className={styles.notChosen}>{t('notify.level.none')}</p>}
			{LEVELS.map((option) => (
				<div key={option}>
					<label className={styles.level}>
						<input
							type="radio"
							name="question-notify-level"
							className={styles.levelInput}
							checked={level === option}
							onChange={() => onLevel(option)}
							aria-describedby={`notify-level-${option}`}
							aria-label={t(`notify.level.${option}`)}
						/>
						<span>
							<span className={styles.levelName}>{t(`notify.level.${option}`)}</span>
							<span className={styles.caption} id={`notify-level-${option}`}>
								{t(`notify.level.${option}Desc`)}
							</span>
						</span>
					</label>
					{option === QuestionNotifyLevel.normal && level === option && (
						<div className={styles.ticks}>
							<Checkbox
								label={t('New answers to this question')}
								checked={newAnswers}
								onChange={(checked) => onTick('notifyOnNewAnswers', checked)}
								name="settings-notify-new-answers"
							/>
							<Checkbox
								label={t('Replies to my answers')}
								checked={repliesToMine}
								onChange={(checked) => onTick('notifyOnReplies', checked)}
								name="settings-notify-replies"
							/>
						</div>
					)}
				</div>
			))}
		</fieldset>
	);
};

export default QuestionLevelChoice;
