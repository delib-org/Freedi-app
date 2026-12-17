import { store } from '@/redux/store';
import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { DB } from '../config';
import { Collections, NotificationFrequency } from '@freedi/shared-types';
import { logError } from '@/utils/errorHandling';

/**
 * Update the default notification frequency for an entire discussion subscription.
 */
export async function updateSubscriptionFrequency(
	topParentId: string,
	frequency: NotificationFrequency,
): Promise<void> {
	try {
		const user = store.getState().creator.creator;
		if (!user) {
			logError(new Error('User not found'), {
				operation: 'engagement.db_branchPreferences.updateSubscriptionFrequency',
			});

			return;
		}

		const subscriptionId = `${user.uid}--${topParentId}`;
		const subscriptionRef = doc(DB, Collections.statementsSubscribe, subscriptionId);

		await updateDoc(subscriptionRef, {
			notificationFrequency: frequency,
			notifyNotChosen: deleteField(), // choosing how often is choosing to hear
			lastUpdate: Date.now(),
		});
	} catch (error) {
		logError(error, {
			operation: 'engagement.db_branchPreferences.updateSubscriptionFrequency',
			metadata: { topParentId, frequency },
		});
	}
}
