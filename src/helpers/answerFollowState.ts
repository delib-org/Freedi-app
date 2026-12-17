import {
	isAnswerMuted,
	QuestionNotifyLevel,
	questionNotifyLevelOf,
	StatementSubscription,
} from '@freedi/shared-types';

/** Why a person hears, or does not hear, the replies under one answer. */
export enum AnswerFollowReason {
	questionQuiet = 'questionQuiet',
	muted = 'muted',
	repliesOff = 'repliesOff',
	author = 'author',
	tookPart = 'tookPart',
	everything = 'everything',
	none = 'none',
}

interface AnswerFollowInput {
	/** The person's own record on the question; null when there is none. */
	questionRecord: StatementSubscription | null;
	/** The person's own record on the answer; null when there is none. */
	answerRecord: StatementSubscription | null;
	isAuthor: boolean;
}

/** The first matching line wins (docs/ia/main-follow-and-mute.md, "Answer states"). */
export function answerFollowReason({
	questionRecord,
	answerRecord,
	isAuthor,
}: AnswerFollowInput): AnswerFollowReason {
	const level = questionNotifyLevelOf(questionRecord);
	const hearsEverything = level === QuestionNotifyLevel.everything;

	if (level === QuestionNotifyLevel.quiet) return AnswerFollowReason.questionQuiet;
	if (isAnswerMuted(answerRecord)) return AnswerFollowReason.muted;
	if (isAuthor && !hearsEverything && questionRecord?.notifyOnReplies === false) {
		return AnswerFollowReason.repliesOff;
	}
	if (isAuthor) return AnswerFollowReason.author;
	if (answerRecord) return AnswerFollowReason.tookPart;

	return hearsEverything ? AnswerFollowReason.everything : AnswerFollowReason.none;
}

/** Whether replies under the answer reach the person. */
export function isFollowing(reason: AnswerFollowReason): boolean {
	return (
		reason === AnswerFollowReason.author ||
		reason === AnswerFollowReason.tookPart ||
		reason === AnswerFollowReason.everything
	);
}

/** Whether the choice sits on the question, so the answer itself cannot change it. */
export function isDecidedByQuestion(reason: AnswerFollowReason): boolean {
	return reason === AnswerFollowReason.questionQuiet || reason === AnswerFollowReason.repliesOff;
}
