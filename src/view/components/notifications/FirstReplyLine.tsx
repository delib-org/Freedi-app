import { FC, useEffect, useMemo, useState } from 'react';
import { Statement } from '@freedi/shared-types';
import Button from '@/view/components/atomic/atoms/Button/Button';
import InlineNote from '@/view/components/atomic/atoms/InlineNote/InlineNote';
import { UI } from '@/constants/common';
import { useAnswerFollow } from '@/controllers/hooks/useAnswerFollow';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { AnswerFollowReason } from '@/helpers/answerFollowState';
import { creatorSelector } from '@/redux/creator/creatorSlice';
import { RootState } from '@/redux/store';
import styles from './FirstReplyLine.module.scss';
import { getCurrentTimestamp } from '@/utils/firebaseUtils';

interface NowFollowingProps {
	answer: Statement;
	/** When this person's replies on this visit were written. */
	replyTimes: number[];
}

const NowFollowing: FC<NowFollowingProps> = ({ answer, replyTimes }) => {
	const { t } = useTranslation();
	const { reason, answerRecord, toggle } = useAnswerFollow(answer);
	const [isDone, setIsDone] = useState(false);

	// The server makes a person a follower with their first reply, and stamps the
	// new record with that reply's time. Any other record was there before.
	const startedNow =
		reason === AnswerFollowReason.tookPart &&
		typeof answerRecord?.createdAt === 'number' &&
		replyTimes.includes(answerRecord.createdAt);

	useEffect(() => {
		if (!startedNow) return;
		const timer = setTimeout(() => setIsDone(true), UI.FIRST_REPLY_LINE_DURATION);

		return () => clearTimeout(timer);
	}, [startedNow]);

	if (!startedNow || isDone) return null;

	return (
		<InlineNote
			variant="info"
			className={styles.line}
			action={
				<Button text={t('notify.answer.mute')} variant="secondary" size="small" onClick={toggle} />
			}
		>
			{t('notify.answer.nowFollowing')}
		</InlineNote>
	);
};

interface FirstReplyLineProps {
	answer: Statement;
	/** Replies from this moment on count; the moment the line is mounted by default. */
	since?: number;
}

/**
 * "You now follow this answer", once, after a person's first reply under it.
 * Reads nothing from the database until they reply.
 */
const FirstReplyLine: FC<FirstReplyLineProps> = ({ answer, since }) => {
	const [mountedAt] = useState(getCurrentTimestamp);
	const userId = useAppSelector(creatorSelector)?.uid;
	const statements = useAppSelector((state: RootState) => state.statements.statements);
	const from = since ?? mountedAt;

	const replyTimes = useMemo(
		() =>
			statements
				.filter(
					(statement) =>
						statement.createdAt >= from &&
						statement.creator?.uid === userId &&
						(statement.parentId === answer.statementId ||
							statement.parents?.includes(answer.statementId)),
				)
				.map((statement) => statement.createdAt),
		[statements, from, userId, answer.statementId],
	);

	return replyTimes.length > 0 ? <NowFollowing answer={answer} replyTimes={replyTimes} /> : null;
};

export default FirstReplyLine;
