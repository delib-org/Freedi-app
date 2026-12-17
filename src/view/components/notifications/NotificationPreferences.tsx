import { FC, useState } from 'react';
import {
	QuestionNotifyLevel,
	questionNotifyLevelOf,
	Statement,
	StatementSubscription,
	StatementType,
} from '@freedi/shared-types';
import InlineNote from '@/view/components/atomic/atoms/InlineNote/InlineNote';
import { setAnswerNotifyChoice } from '@/controllers/db/subscriptions/answerNotifyChoices';
import {
	setNotifyChannel,
	setQuestionNotifyLevel,
} from '@/controllers/db/subscriptions/followAndMute';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { creatorSelector } from '@/redux/creator/creatorSlice';
import ChannelChoice from './ChannelChoice';
import QuestionLevelChoice from './QuestionLevelChoice';
import styles from './notificationPreferences.module.scss';

interface NotificationPreferencesProps {
	statement: Statement;
	/** The person's own record: undefined while loading, null when there is none. */
	record: StatementSubscription | null | undefined;
}

/**
 * The notification panel of a question (what, then how) or a space (how only).
 * Saved at once. What is shown is the live record, so a refused save puts the
 * choice back by itself. IA: docs/ia/main-follow-and-mute.md.
 */
const NotificationPreferences: FC<NotificationPreferencesProps> = ({ statement, record }) => {
	const { t } = useTranslation();
	const creator = useAppSelector(creatorSelector);
	const [hasFailed, setHasFailed] = useState(false);

	if (!creator) return null;
	if (record === undefined) {
		return <p className={styles.notificationPreferences}>{t('Loading preferences...')}</p>;
	}

	const isQuestion = statement.statementType === StatementType.question;
	const level = isQuestion ? questionNotifyLevelOf(record) : undefined;
	const hasChosen = !isQuestion || level !== undefined;

	const save = (saving: Promise<void>): void => {
		setHasFailed(false);
		// Already logged by the controller.
		saving.catch(() => setHasFailed(true));
	};

	return (
		<div className={styles.notificationPreferences}>
			{isQuestion && (
				<QuestionLevelChoice
					level={level}
					newAnswers={record?.notifyOnNewAnswers !== false}
					repliesToMine={record?.notifyOnReplies !== false}
					onLevel={(next) => save(setQuestionNotifyLevel(statement, creator, next, record))}
					onTick={(key, value) => save(setAnswerNotifyChoice(statement, creator, key, value))}
				/>
			)}
			{statement.statementType === StatementType.group && (
				<p className={styles.caption}>{t('notify.space.scope')}</p>
			)}
			<ChannelChoice
				creator={creator}
				record={record}
				isOff={!hasChosen}
				warnWhenAllOff={hasChosen && level !== QuestionNotifyLevel.quiet}
				onChannel={(channel, on) => save(setNotifyChannel(statement, creator, channel, on))}
			/>
			{hasFailed && (
				<InlineNote variant="error">{t('Could not save. Please try again.')}</InlineNote>
			)}
		</div>
	);
};

export default NotificationPreferences;
