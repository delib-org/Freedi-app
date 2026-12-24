import { NotificationFrequency, StatementSubscription } from '@freedi/shared-types';
import {
	AnswerFollowReason,
	answerFollowReason,
	isDecidedByQuestion,
	isFollowing,
} from '../answerFollowState';

const record = (fields: Partial<StatementSubscription> = {}) =>
	({ getInAppNotification: true, ...fields }) as StatementSubscription;
const quiet = record({ notificationFrequency: NotificationFrequency.NONE });
const everything = record({ notifyOnAllReplies: true });

describe('answerFollowReason', () => {
	const reasonOf = (
		questionRecord: StatementSubscription | null,
		answerRecord: StatementSubscription | null,
		isAuthor = false,
	) => answerFollowReason({ questionRecord, answerRecord, isAuthor });

	it.each([
		['Quiet beats a follow', quiet, record(), false, AnswerFollowReason.questionQuiet],
		['Quiet beats a mute and authorship', quiet, quiet, true, AnswerFollowReason.questionQuiet],
		['a mute beats Everything', everything, quiet, false, AnswerFollowReason.muted],
		['a mute beats authorship', null, quiet, true, AnswerFollowReason.muted],
		[
			'an author with replies off',
			record({ notifyOnReplies: false }),
			record(),
			true,
			AnswerFollowReason.repliesOff,
		],
		[
			'Everything ignores the replies tick',
			record({ notifyOnAllReplies: true, notifyOnReplies: false }),
			null,
			true,
			AnswerFollowReason.author,
		],
		[
			'the replies tick is only for authors',
			record({ notifyOnReplies: false }),
			record(),
			false,
			AnswerFollowReason.tookPart,
		],
		['an author', null, null, true, AnswerFollowReason.author],
		['took part', null, record(), false, AnswerFollowReason.tookPart],
		['Everything', everything, null, false, AnswerFollowReason.everything],
		['Normal without taking part', record(), null, false, AnswerFollowReason.none],
		['nothing chosen', null, null, false, AnswerFollowReason.none],
	])('%s', (_name, question, answer, isAuthor, expected) => {
		expect(reasonOf(question, answer, isAuthor)).toBe(expected);
	});

	it('groups the reasons by what the row can do', () => {
		const all = Object.values(AnswerFollowReason);
		expect(all.filter(isFollowing)).toEqual(['author', 'tookPart', 'everything']);
		expect(all.filter(isDecidedByQuestion)).toEqual(['questionQuiet', 'repliesOff']);
	});
});
