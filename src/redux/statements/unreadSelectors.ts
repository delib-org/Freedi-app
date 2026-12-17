import type { Creator } from '@freedi/shared-types';
import { computeUnreadMessages } from '@/helpers/unreadMessages';
import { statementSelector, statementSubscriptionSelector } from './statementsSlice';

type UnreadRoot = Parameters<ReturnType<typeof statementSelector>>[0] & {
	creator?: { creator: Creator | null };
};

/**
 * Unread messages under one statement for the signed-in person. Returns a
 * number, so a card re-renders only when its own number changes.
 *
 * The person's mark comes from the subscription doc in Redux (spaces and the
 * questions Home lists) and from the seenMessageCounts map (their read marks in
 * the space, fetched once); when both exist the larger wins, since a mark only
 * ever grows. No mark anywhere = never opened = no number, except on what the
 * person wrote: they have seen it, so every reply is new to them.
 */
export const unreadMessagesSelector =
	(statementId: string | undefined) =>
	(state: UnreadRoot): number => {
		if (!statementId) return 0;
		const statement = statementSelector(statementId)(state);
		const subscription = statementSubscriptionSelector(statementId)(state);
		const mapped = state.statements.seenMessageCounts[statementId];
		const uid = state.creator?.creator?.uid;
		const isMine = Boolean(uid) && statement?.creatorId === uid;
		if (!subscription && mapped === undefined && !isMine) return 0;

		const count =
			statement?.descendantMessageCount ?? state.statements.fetchedMessageCounts[statementId];

		return computeUnreadMessages(count, {
			seenMessageCount: Math.max(subscription?.seenMessageCount ?? 0, mapped ?? 0),
		});
	};
