import { useState } from 'react';
import { Statement, StatementSubscription } from '@freedi/shared-types';
import { followAnswer, muteAnswer } from '@/controllers/db/subscriptions/followAndMute';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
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
	const answerRecord = useOwnSubscription(answer.statementId);
	const questionRecord = useOwnSubscription(answer.parentId);
	const [hasFailed, setHasFailed] = useState(false);

	const reason =
		answerRecord === undefined || questionRecord === undefined
			? undefined
			: answerFollowReason({
					answerRecord,
					questionRecord,
					isAuthor: !!creator && answer.creator?.uid === creator.uid,
				});

	const toggle = (): void => {
		if (!creator || reason === undefined || answerRecord === undefined) return;
		setHasFailed(false);
		const saving = isFollowing(reason)
			? muteAnswer(answer, creator)
			: followAnswer(answer, creator, answerRecord);
		// Logged by the controller; the live record puts the shown state back.
		saving.catch(() => setHasFailed(true));
	};

	return { reason, answerRecord, hasFailed, toggle };
}
