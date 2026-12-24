import { useMemo, useCallback } from 'react';
import { useAppSelector } from './reduxHooks';
import { NotificationFrequency, questionNotifyLevelOf } from '@freedi/shared-types';
import type { StatementSubscription } from '@freedi/shared-types';
import { updateSubscriptionFrequency } from '@/controllers/db/engagement/db_branchPreferences';
import type { BranchBellState } from '@/view/components/atomic/atoms/BranchBell/BranchBell';

/**
 * Hook to manage the notification bell of a space or top-level question.
 * Reads the current frequency from the subscription data and provides
 * a handler to update it.
 *
 * @param topParentId - The top-level discussion ID
 */
export function useBranchBell(topParentId: string): {
	state: BranchBellState;
	onFrequencyChange: (frequency: NotificationFrequency) => void;
} {
	const subscriptions = useAppSelector((state) => state.statements.statementSubscription);

	const state = useMemo((): BranchBellState => {
		const subscription = subscriptions.find(
			(sub: StatementSubscription) => sub.statementId === topParentId,
		);

		if (!subscription) return 'unsubscribed';

		if (subscription.notificationFrequency) {
			return frequencyToState(subscription.notificationFrequency);
		}

		// Came in, and has not chosen to hear anything yet
		if (questionNotifyLevelOf(subscription) === undefined) return 'unsubscribed';

		// Default: subscribed with instant
		return 'instant';
	}, [subscriptions, topParentId]);

	const onFrequencyChange = useCallback(
		(frequency: NotificationFrequency) => {
			updateSubscriptionFrequency(topParentId, frequency);
		},
		[topParentId],
	);

	return { state, onFrequencyChange };
}

function frequencyToState(freq: NotificationFrequency): BranchBellState {
	switch (freq) {
		case NotificationFrequency.INSTANT:
			return 'instant';
		case NotificationFrequency.DAILY:
			return 'daily';
		case NotificationFrequency.WEEKLY:
			return 'weekly';
		case NotificationFrequency.NONE:
			return 'muted';
		default:
			return 'unsubscribed';
	}
}
