import { NotificationFrequency, Statement, StatementSubscription } from '@freedi/shared-types';
import { followAnswer, muteAnswer } from '@/controllers/db/subscriptions/followAndMute';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { usePendingRecord } from '@/controllers/hooks/usePendingRecord';
import { useOwnSubscription } from '@/controllers/hooks/useOwnSubscription';
import { AnswerFollowReason, answerFollowReason, isFollowing } from '@/helpers/answerFollowState';
import { creatorSelector } from '@/redux/creator/creatorSlice';

interface AnswerFollow {
	/** Undefined until both records are known: never show a guessed state. */
	reason: AnswerFollowReason | undefined;
	/** The person's own record on the answer, as useOwnSubscription gives it. */
	answerRecord: StatementSubscription | null | undefined;
	hasFailed: boolean;
	toggle: () => void;
}

/** Whether the signed-in person hears the replies under an answer, and the switch for it. */
export function useAnswerFollow(answer: Statement): AnswerFollow {
	const creator = useAppSelector(creatorSelector);
	const saved = useOwnSubscription(answer.statementId);
	const { shown: answerRecord, hasFailed, save } = usePendingRecord(saved);
	const questionRecord = useOwnSubscription(answer.parentId);

	const reason =
		answerRecord === undefined || questionRecord === undefined
			? undefined
			: answerFollowReason({
					answerRecord,
					questionRecord,
					isAuthor: !!creator && answer.creator?.uid === creator.uid,
				});

	const toggle = (): void => {
		if (!creator || reason === undefined || saved === undefined) return;
		if (isFollowing(reason)) {
			save({ notificationFrequency: NotificationFrequency.NONE }, muteAnswer(answer, creator));
		} else {
			save(
				{ notificationFrequency: undefined, getInAppNotification: true },
				followAnswer(answer, creator, saved),
			);
		}
	};

	return { reason, answerRecord, hasFailed, toggle };
}
