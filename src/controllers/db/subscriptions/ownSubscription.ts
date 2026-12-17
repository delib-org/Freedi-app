import { getDoc, onSnapshot, updateDoc, UpdateData } from 'firebase/firestore';
import { Creator, Role, Statement, StatementSubscription } from '@freedi/shared-types';
import { getStatementSubscriptionId } from '@/controllers/general/helpers';
import { subscribeWhenAuthenticated } from '@/controllers/utils/subscribeWhenAuthenticated';
import { notificationService } from '@/services/notificationService';
import { createSubscriptionRef, getCurrentTimestamp } from '@/utils/firebaseUtils';
import { guardUnsubscribe } from '@/utils/firestorePersistenceFallback';
import { logError } from '@/utils/errorHandling';
import { setStatementSubscriptionToDB, updateNotificationPreferences } from './setSubscriptions';

/** Other people can read parts of these records, so a new one stores no email address. */
function withoutEmail(creator: Creator): Creator {
	const rest = { ...creator };
	delete rest.email;

	return rest;
}

/** The copied latest replies carry their writers' emails. */
function withoutLatestReplies(statement: Statement): Statement {
	const rest = { ...statement };
	delete rest.lastSubStatements;

	return rest;
}

function subscriptionIdOf(statementId: string, userId: string): string {
	const subscriptionId = getStatementSubscriptionId(statementId, userId);
	if (!subscriptionId) throw new Error('Could not build the subscription id');

	return subscriptionId;
}

/**
 * Saves `fields` on the person's own record on `statement`, creating the record
 * when there is none. setStatementSubscriptionToDB returns early when it exists,
 * so it only creates here.
 */
export async function saveOnOwnSubscription(
	statement: Statement,
	creator: Creator,
	fields: UpdateData<StatementSubscription>,
): Promise<void> {
	const { statementId } = statement;
	await setStatementSubscriptionToDB({
		statement: withoutLatestReplies(statement),
		creator: withoutEmail(creator),
		role: Role.member,
	});
	await updateDoc(createSubscriptionRef(subscriptionIdOf(statementId, creator.uid)), {
		...fields,
		statementId, // satisfies the subscription rules
		lastUpdate: getCurrentTimestamp(),
	});
}

/**
 * A yes switches in-app on for the matching record if it was off and, when the
 * browser already allows it, registers push on this device. It never asks for
 * permission and never switches a channel off.
 */
export async function enableChannelsFor(statement: Statement, creator: Creator): Promise<void> {
	const { statementId } = statement;
	const ref = createSubscriptionRef(subscriptionIdOf(statementId, creator.uid));

	let snap = await getDoc(ref);
	if (!snap.exists()) {
		// The answer's own subscription is written in the background after publish;
		// if it has not landed yet, write it here instead of losing the choice.
		await setStatementSubscriptionToDB({
			statement,
			creator,
			role: Role.member,
			getInAppNotification: true,
			...notificationService.getPushSubscriptionFields(),
		});
		snap = await getDoc(ref);
		if (!snap.exists()) return;
	}

	const data = snap.data() as StatementSubscription;
	const granted = notificationService.safeGetPermission() === 'granted';
	const patch: { getInAppNotification?: boolean; getPushNotification?: boolean } = {};
	if (data.getInAppNotification === false) patch.getInAppNotification = true;
	if (granted && data.getPushNotification !== true) patch.getPushNotification = true;
	if (Object.keys(patch).length > 0) {
		await updateNotificationPreferences(statementId, creator.uid, patch);
	}
	if (granted) {
		await notificationService.registerForStatementNotifications(creator.uid, null, statementId);
	}
}

/**
 * Follows the person's own record on a statement; `null` means there is none.
 * Every screen showing a choice reads it from here, so they always agree, and a
 * refused write puts the shown choice back by itself.
 */
export function listenToOwnSubscription(
	statementId: string,
	userId: string,
	onChange: (record: StatementSubscription | null) => void,
): () => void {
	const unsubscribe = subscribeWhenAuthenticated(() =>
		onSnapshot(
			createSubscriptionRef(subscriptionIdOf(statementId, userId)),
			(snap) => onChange(snap.exists() ? (snap.data() as StatementSubscription) : null),
			(error) => {
				onChange(null);
				if (error.code === 'permission-denied') return;
				logError(error, {
					operation: 'subscriptions.ownSubscription.listenToOwnSubscription',
					userId,
					statementId,
				});
			},
		),
	);

	return guardUnsubscribe(unsubscribe, 'subscriptions.ownSubscription.unsubscribe');
}
