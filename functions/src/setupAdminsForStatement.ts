import { getAuth } from 'firebase-admin/auth';
import type { DocumentReference } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v1';
import {
	Collections,
	Role,
	Statement,
	StatementSubscription,
	createSubscription,
	isContainer,
	isNoDeviceId,
} from '@freedi/shared-types';
import { db } from './db';
import { logError } from './utils/errorHandling';
import { lookupPersonIdentities, neutralIdentity, PersonIdentity } from './utils/personIdentity';
import { nearestContainerAbove } from './utils/nearestContainer';
import { trustedAdminUids } from './utils/subscriptionIdentity';

const TOP = 'top';
/** Cap on inherited admins, against escalation in deep hierarchies. */
export const MAX_INHERITED_ADMINS = 20;
const MILLIS_PER_SECOND = 1000;
const PROFILE_LOOKUP_TIMEOUT_SECONDS = 5;
/** A hung Auth or usersV2 call must not delay, or outlive the trigger with, the admin docs. */
export const PROFILE_LOOKUP_TIMEOUT_MS = PROFILE_LOOKUP_TIMEOUT_SECONDS * MILLIS_PER_SECOND;

/** Admin uids of `statementId`, from genuine admin subscriptions only. */
async function readTrustedAdmins(statementId: string): Promise<string[]> {
	const snap = await db
		.collection(Collections.statementsSubscribe)
		.where('statementId', '==', statementId)
		.where('role', '==', Role.admin)
		.get();

	// Only docs whose id is {userId}--{statementId}; the uid comes from userId,
	// never from user.uid (the server's copies store the statement's creator there).
	return trustedAdminUids(snap.docs, statementId);
}

function withLookupTimeout<T>(lookup: Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`Profile lookup timed out after ${PROFILE_LOOKUP_TIMEOUT_MS}ms`)),
			PROFILE_LOOKUP_TIMEOUT_MS,
		);
	});

	return Promise.race([lookup, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Who the inherited admins really are, in the order given. Never fails: a lookup
 * problem must not cost anyone their admin subscription, so it degrades to a
 * nameless identity (the client shows a neutral name), never to the creator's.
 */
async function identitiesOfInheritedAdmins(
	uids: string[],
	statementId: string,
): Promise<PersonIdentity[]> {
	if (uids.length === 0) return [];
	const logLookupError = (error: unknown): void =>
		logError(error, {
			operation: 'statementCreation.setupAdminsForStatement.identities',
			statementId,
			metadata: { admins: uids.length },
		});
	try {
		const found = await withLookupTimeout(
			lookupPersonIdentities(db, getAuth(), uids, { onAuthFailure: logLookupError }),
		);

		return uids.map((uid) => found.get(uid) ?? neutralIdentity(uid));
	} catch (error) {
		logLookupError(error);

		return uids.map(neutralIdentity);
	}
}

interface InheritedHost {
	uid: string;
	/** The space or question the role comes from. */
	inheritedFrom: string;
}

/**
 * The hosts a container takes from above: those of its top and of its nearest
 * container (an answer in between has an author, not hosts), capped.
 */
async function hostsAbove(statement: Statement): Promise<InheritedHost[]> {
	const { statementId, parentId } = statement;
	const topParentId = statement.topParentId || parentId;
	const hosts = new Map<string, string>();
	const addHostsOf = async (levelId: string | undefined): Promise<void> => {
		if (!levelId || levelId === TOP || levelId === statementId) return;
		for (const uid of await readTrustedAdmins(levelId)) {
			if (uid !== statement.creator.uid && !hosts.has(uid)) hosts.set(uid, levelId);
		}
	};

	await addHostsOf(topParentId);
	if (parentId !== topParentId) await addHostsOf(await nearestContainerAbove(db, statement));

	if (hosts.size > MAX_INHERITED_ADMINS) {
		logger.warn(
			`Admin cap hit: ${hosts.size} inherited admins for statement ${statementId}, limiting to ${MAX_INHERITED_ADMINS}`,
		);
	}

	return [...hosts]
		.slice(0, MAX_INHERITED_ADMINS)
		.map(([uid, inheritedFrom]) => ({ uid, inheritedFrom }));
}

/**
 * One admin record. createSubscription() sets no createdAt, yet the Members list
 * and its count query order by it, so a record without one is never listed; the
 * admins joined when the statement was created. It also stores the statement's
 * creator as `user` whoever the subscriber is, so the real person goes on top.
 */
function adminRecord(
	statement: Statement,
	person: Statement['creator'] | PersonIdentity,
): StatementSubscription | undefined {
	const subscription = createSubscription({
		statement,
		role: Role.admin,
		user: person,
		getEmailNotification: true,
		getInAppNotification: true,
		getPushNotification: true,
	});

	return subscription && { ...subscription, createdAt: statement.createdAt, user: person };
}

async function inheritedRecords(
	statement: Statement,
	hosts: InheritedHost[],
): Promise<StatementSubscription[]> {
	const people = await identitiesOfInheritedAdmins(
		hosts.map(({ uid }) => uid),
		statement.statementId,
	);

	return people.flatMap((person, index) => {
		const record = adminRecord(statement, person);

		return record ? [{ ...record, inheritedFrom: hosts[index].inheritedFrom }] : [];
	});
}

const recordRef = (subscriptionId: string): DocumentReference =>
	db.collection(Collections.statementsSubscribe).doc(subscriptionId);

/**
 * Sets up the admin records of a new statement. The creator always gets one. A
 * container (a space, a question, a document) also gets its hosts from above.
 * An answer or a message gets none: every host check looks up from it to the
 * containers above, so a copy per host on each answer would only cost writes.
 */
export async function setupAdminsForStatement(statement: Statement): Promise<void> {
	try {
		// A student without a device has no account: the teacher's role is on the lesson.
		const own = isNoDeviceId(statement.creator.uid)
			? undefined
			: adminRecord(statement, statement.creator);
		const inherited = isContainer(statement)
			? await inheritedRecords(statement, await hostsAbove(statement))
			: [];

		const batch = db.batch();
		// Merge, so the client's own write of this subscription is completed, not replaced.
		for (const record of own ? [own, ...inherited] : inherited) {
			batch.set(recordRef(record.statementsSubscribeId), record, { merge: true });
		}
		await batch.commit();
	} catch (error) {
		logError(error, {
			operation: 'statementCreation.setupAdminsForStatement',
			statementId: statement.statementId,
			userId: statement.creator?.uid,
		});
		throw error;
	}
}

/**
 * Gives an answer that became a question or a document the hosts it did not need
 * before. A record someone already has there keeps its notification choices.
 */
export async function setupHostsOfNewContainer(statement: Statement): Promise<void> {
	const hosts = await hostsAbove(statement);
	if (hosts.length === 0) return;
	const records = await inheritedRecords(statement, hosts);
	const existing = await db.getAll(
		...records.map(({ statementsSubscribeId }) => recordRef(statementsSubscribeId)),
	);

	const batch = db.batch();
	records.forEach((record, index) => {
		const { role, inheritedFrom, statementsSubscribeId } = record;
		const isNew = !existing[index].exists;
		batch.set(recordRef(statementsSubscribeId), isNew ? record : { role, inheritedFrom }, {
			merge: true,
		});
	});
	await batch.commit();
}
