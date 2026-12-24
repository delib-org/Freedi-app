import { FC } from 'react';
import {
	NotificationFrequency,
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

/** How each level reads on the record, to show it while it is being saved. */
const LEVEL_FIELDS: Record<QuestionNotifyLevel, Partial<StatementSubscription>> = {
	[QuestionNotifyLevel.everything]: {
		notifyNotChosen: undefined,
		notifyOnAllReplies: true,
		notificationFrequency: undefined,
	},
	[QuestionNotifyLevel.normal]: {
		notifyNotChosen: undefined,
		notifyOnAllReplies: undefined,
		notificationFrequency: undefined,
	},
	[QuestionNotifyLevel.quiet]: {
		notifyNotChosen: undefined,
		notificationFrequency: NotificationFrequency.NONE,
	},
};

interface NotificationPreferencesProps {
	statement: Statement;
	/** The person's own record: undefined while loading, null when there is none. */
	record: StatementSubscription | null | undefined;
	hasFailed: boolean;
	save: (fields: Partial<StatementSubscription>, saving: Promise<void>) => void;
}

/**
 * The notification panel of a question (what, then how) or a space (how only).
 * Saved at once. IA: docs/ia/main-follow-and-mute.md.
 */
const NotificationPreferences: FC<NotificationPreferencesProps> = ({
	statement,
	record,
	hasFailed,
	save,
}) => {
	const { t } = useTranslation();
	const creator = useAppSelector(creatorSelector);

	if (!creator) return null;
	if (record === undefined) {
		return <p className={styles.notificationPreferences}>{t('Loading preferences...')}</p>;
	}

	const isQuestion = statement.statementType === StatementType.question;
	const level = isQuestion ? questionNotifyLevelOf(record) : undefined;
	const hasChosen = !isQuestion || level !== undefined;

	return (
		<div className={styles.notificationPreferences}>
			{isQuestion && (
				<QuestionLevelChoice
					level={level}
					newAnswers={record?.notifyOnNewAnswers !== false}
					repliesToMine={record?.notifyOnReplies !== false}
					onLevel={(next) =>
						save(LEVEL_FIELDS[next], setQuestionNotifyLevel(statement, creator, next, record))
					}
					onTick={(key, value) =>
						save({ [key]: value }, setAnswerNotifyChoice(statement, creator, key, value))
					}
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
				onChannel={(channel, on) =>
					save({ [channel]: on }, setNotifyChannel(statement, creator, channel, on))
				}
			/>
			{hasFailed && (
				<InlineNote variant="error">{t('Could not save. Please try again.')}</InlineNote>
			)}
		</div>
	);
};

export default NotificationPreferences;
