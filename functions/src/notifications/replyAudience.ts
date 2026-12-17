/**
 * Who hears a reply, once each person's own choices are applied
 * (docs/ia/main-follow-and-mute.md, "Who wins"):
 *
 *  1. Quiet on the question: nothing from it.
 *  2. Mute on the answer: nothing from its discussion.
 *  3. Everything on the question: every reply in it.
 *  4. Otherwise: whoever follows what was replied to, or the answer above it,
 *     except an author who turned "replies to my answers" off.
 *
 * The level decides what a person hears. How it reaches them (channels,
 * frequency, general settings) is decided afterwards, by `resolveDelivery`.
 */
import {
	Collections,
	isAnswerMuted,
	QuestionNotifyLevel,
	questionNotifyLevelOf,
	Statement,
	StatementSubscription,
	StatementType,
} from '@freedi/shared-types';
import type { Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v1';
import { expectedSubscriptionId, genuineSubscriberUid } from '../utils/subscriptionIdentity';
import {
	EXCLUDED_SUBSCRIBER_ROLES,
	loadBlockedAbove,
	loadSubscribers,
	type SubscriberChannels,
} from './subscriberDelivery';

const TOP = 'top';
/** Replies nested deeper than this are treated as having no question above them. */
const MAX_LEVELS_UP = 20;

type Audience = Map<string, SubscriberChannels>;

/** The answer a discussion belongs to and the question above it, where they exist. */
export interface Discussion {
	answer?: Statement;
	question?: Statement;
}

/** Walks up from `start` (itself included) to the nearest question. One read per level passed. */
export async function findDiscussion(db: Firestore, start: Statement): Promise<Discussion> {
	let answer: Statement | undefined;
	let current: Statement | undefined = start;

	for (let level = 0; current && level < MAX_LEVELS_UP; level++) {
		if (current.statementType === StatementType.question) return { answer, question: current };
		if (current.statementType === StatementType.group) return { answer };
		if (!answer && current.statementType === StatementType.option) answer = current;
		if (!current.parentId || current.parentId === TOP) return { answer };

		const snap = await db.collection(Collections.statements).doc(current.parentId).get();
		current = snap.data() as Statement | undefined;
	}

	return { answer };
}

/** People on "Everything", with the channels of their record on the question. */
async function loadEverythingFollowers(
	db: Firestore,
	questionId: string,
	parent: Statement,
): Promise<Audience> {
	const snap = await db
		.collection(Collections.statementsSubscribe)
		.where('statementId', '==', questionId)
		.where('notifyOnAllReplies', '==', true)
		.get();
	const followers: Audience = new Map();
	if (snap.docs.length === 0) return followers;

	const blocked = await loadBlockedAbove(db, parent);
	snap.docs.forEach((doc) => {
		const sub = doc.data() as StatementSubscription;
		const uid = genuineSubscriberUid(doc.id, sub, questionId);
		if (!uid || blocked.has(uid)) return;
		followers.set(uid, {
			sub,
			inApp: sub.getInAppNotification === true,
			push: sub.getPushNotification === true,
			email: sub.getEmailNotification === true,
		});
	});

	return followers;
}

/** Each person's own record on one statement, by uid; people without one are left out. */
async function loadOwnRecords(
	db: Firestore,
	uids: string[],
	statementId: string | undefined,
): Promise<Map<string, StatementSubscription>> {
	const records = new Map<string, StatementSubscription>();
	if (!statementId || uids.length === 0) return records;

	const subscriptions = db.collection(Collections.statementsSubscribe);
	const snaps = await db.getAll(
		...uids.map((uid) => subscriptions.doc(expectedSubscriptionId(uid, statementId))),
	);
	snaps.forEach((snap, index) => {
		if (snap.exists) records.set(uids[index], snap.data() as StatementSubscription);
	});

	return records;
}

function isShutOut(record: StatementSubscription | undefined): boolean {
	return !!record && EXCLUDED_SUBSCRIBER_ROLES.includes(record.role);
}

async function applyChoices(
	db: Firestore,
	reply: Statement,
	parent: Statement,
	followers: Audience,
): Promise<Audience> {
	const { answer, question } = await findDiscussion(db, parent);
	const isMessage = reply.statementType === StatementType.statement;
	const isNested = !!answer && answer.statementId !== parent.statementId;

	const answerFollowers: Audience = isNested
		? await loadSubscribers(db, answer.statementId, answer)
		: new Map();
	const everything: Audience =
		question && isMessage
			? await loadEverythingFollowers(db, question.statementId, parent)
			: new Map();

	// The record on what was replied to is the closest one, so its channels win.
	const candidates: Audience = new Map([...everything, ...answerFollowers, ...followers]);
	const uids = [...candidates.keys()];
	const [questionRecords, answerRecords] = await Promise.all([
		loadOwnRecords(db, uids, question?.statementId),
		loadOwnRecords(db, uids, answer?.statementId),
	]);

	const audience: Audience = new Map();
	for (const [uid, channels] of candidates) {
		const onQuestion = questionRecords.get(uid);
		const onAnswer = answerRecords.get(uid);
		if (isShutOut(onQuestion) || isShutOut(onAnswer)) continue;
		if (questionNotifyLevelOf(onQuestion) === QuestionNotifyLevel.quiet) continue;
		if (isAnswerMuted(onAnswer)) continue;

		const viaEverything = everything.get(uid);
		if (viaEverything) {
			audience.set(uid, viaEverything);
			continue;
		}
		const isAuthor = answer?.creator?.uid === uid;
		if (isMessage && isAuthor && onQuestion?.notifyOnReplies === false) continue;
		audience.set(uid, channels);
	}

	return audience;
}

/**
 * The people who hear `reply`, starting from the followers of what was replied
 * to. A message in a question's own discussion needs no extra reads: its
 * followers already carry their question record, and whoever came in without
 * choosing a level is left out. A failed read must not cost
 * everyone their notice, so the followers are then used as they are.
 */
export async function resolveReplyAudience(
	db: Firestore,
	reply: Statement,
	parent: Statement,
	followers: Audience,
): Promise<Audience> {
	if (parent.statementType === StatementType.group) return followers;
	if (parent.statementType === StatementType.question) {
		return new Map(
			[...followers].filter(([, { sub }]) => questionNotifyLevelOf(sub) !== undefined),
		);
	}

	try {
		return await applyChoices(db, reply, parent, followers);
	} catch (error) {
		logger.warn('Could not read the follow and mute choices; delivering to the followers', {
			statementId: reply.statementId,
			parentId: parent.statementId,
			error: error instanceof Error ? error.message : String(error),
		});

		return followers;
	}
}
