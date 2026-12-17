import type { Firestore } from 'firebase-admin/firestore';
import {
	Collections,
	Role,
	Statement,
	createSubscription,
	isContainer,
	isNoDeviceId,
} from '@freedi/shared-types';
import { logError } from './utils/errorHandling';
import { isCountableMessage } from './unread/messageCounter';

/** gRPC status code Firestore uses when create() targets an existing doc. */
const ALREADY_EXISTS_CODE = 6;

type Person = Statement['creator'];

/** People who replied are not shown each other's email, so none is stored. */
function withoutEmail({ uid, displayName, photoURL, isAnonymous }: Person): Person {
	return {
		uid,
		displayName,
		...(photoURL ? { photoURL } : {}),
		...(isAnonymous === undefined ? {} : { isAnonymous }),
	};
}

/**
 * Replying to an answer (or to a message) makes a person follow it: later
 * replies reach them in the app and by push, not by email. A record they already
 * have, whatever it says, is left as it is. Never throws: a reply must not fail
 * because its writer could not be made a follower.
 */
export async function followRepliedItem(
	db: Firestore,
	reply: Statement,
	parent: Statement,
): Promise<void> {
	const replier = reply.creator;
	if (!isCountableMessage(reply) || isContainer(parent) || isNoDeviceId(replier.uid)) return;
	// The author has (or is about to get) an admin record of their own.
	if (replier.uid === parent.creator.uid) return;

	const item: Statement = { ...parent, creator: withoutEmail(parent.creator) };
	// The copied latest replies carry their writers' emails.
	delete item.lastSubStatements;

	try {
		const record = createSubscription({
			statement: item,
			user: replier,
			role: Role.member,
			getInAppNotification: true,
			getPushNotification: true,
			getEmailNotification: false,
		});
		if (!record) return;
		await db
			.collection(Collections.statementsSubscribe)
			.doc(record.statementsSubscribeId)
			// createSubscription() puts the statement's creator in `user`.
			.create({ ...record, user: withoutEmail(replier), createdAt: reply.createdAt });
	} catch (error) {
		if ((error as { code?: number })?.code === ALREADY_EXISTS_CODE) return;
		logError(error, {
			operation: 'statementCreation.followRepliedItem',
			userId: replier.uid,
			statementId: parent.statementId,
		});
	}
}
