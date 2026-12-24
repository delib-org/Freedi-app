import type { Firestore } from 'firebase-admin/firestore';
import {
	Collections,
	Role,
	Statement,
	StatementType,
	createSubscription,
	isContainer,
	isNoDeviceId,
} from '@freedi/shared-types';
import { findDiscussion } from './notifications/replyAudience';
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

/** The answer whose discussion `parent` belongs to, else `parent` itself. */
async function followedItem(db: Firestore, parent: Statement): Promise<Statement> {
	if (parent.statementType === StatementType.option) return parent;

	return (await findDiscussion(db, parent)).answer ?? parent;
}

/**
 * Replying anywhere in the discussion under an answer makes a person follow that
 * answer; replying to a message outside any answer makes them follow the
 * message. Later replies reach them in the app and by push, not by email. A record they already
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

	try {
		const followed = await followedItem(db, parent);
		// The author has (or is about to get) an admin record of their own.
		if (replier.uid === followed.creator.uid) return;

		const item: Statement = { ...followed, creator: withoutEmail(followed.creator) };
		// The copied latest replies carry their writers' emails.
		delete item.lastSubStatements;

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
