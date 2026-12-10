/**
 * Delivery of Research Mode emails. A transactional claim means that the queue
 * trigger and the hourly run cannot both send one; the run also takes daily
 * emails whose hour has come and rescues what failed or was cut off.
 */
import {
	FieldPath,
	FieldValue,
	getFirestore,
	type DocumentReference,
	type Firestore,
} from 'firebase-admin/firestore';
import {
	Collections,
	EMAIL_SECTIONS_PLACEHOLDER,
	findResearchPlace,
	NotificationQueueStatus,
	RESEARCH_EMAIL_PREFIX,
	type NotificationQueueItem,
	type Statement,
} from '@freedi/shared-types';
import { routeToChannels } from '../engagement/notifications/channelRouter';
import { isRecipientExcluded } from '../notifications/subscriberDelivery';
import { logError } from '../utils/errorHandling';
import { mayStillReceive } from './researchEmailAccess';

const RUN_LIMIT = 1000;
const CONCURRENCY = 10;
const MAX_ATTEMPTS = 3;
const STUCK_MS = 15 * 60 * 1000;
/** Range end for a document-id prefix query. */
const ID_PREFIX_END = '\uf8ff';
const GONE = 'Nothing left to tell, or not to this person';

export function isResearchEmailId(queueItemId: string): boolean {
	return queueItemId.startsWith(RESEARCH_EMAIL_PREFIX);
}

async function claim(
	db: Firestore,
	ref: DocumentReference,
	now: number,
): Promise<NotificationQueueItem | null> {
	return db.runTransaction(async (transaction) => {
		const item = (await transaction.get(ref)).data() as NotificationQueueItem | undefined;
		if (!item) return null;
		const isDue = item.status === NotificationQueueStatus.PENDING && (item.deliverAt ?? 0) <= now;
		const isStuck =
			item.status === NotificationQueueStatus.PROCESSING &&
			now - (item.processedAt ?? item.createdAt) >= STUCK_MS;
		if (!isDue && !isStuck) return null;

		const retryCount = (item.retryCount ?? 0) + 1;
		transaction.update(ref, {
			status: NotificationQueueStatus.PROCESSING,
			processedAt: now,
			retryCount,
		});

		return { ...item, retryCount };
	});
}

/** What was deleted, or belongs to a document whose mode is off, is left out. */
async function readSections(db: Firestore, item: NotificationQueueItem): Promise<string[]> {
	const load = async (id: string) =>
		(await db.collection(Collections.statements).doc(id).get()).data() as Statement | undefined;
	const kept = await Promise.all(
		(item.emailSections ?? []).map(async ({ statementId, html }) =>
			(await findResearchPlace(load, statementId)) ? [html] : [],
		),
	);

	return kept.flat();
}

/** The texts are not kept once they are not needed. */
async function finish(
	ref: DocumentReference,
	status: NotificationQueueStatus,
	error?: string,
): Promise<void> {
	await ref.update({
		status,
		processedAt: Date.now(),
		emailHtml: FieldValue.delete(),
		emailSections: FieldValue.delete(),
		...(error && { error }),
	});
}

/** Sends one, unless it is taken, not due, or nothing may be sent any more. */
export async function deliverResearchEmail(
	queueItemId: string,
	db: Firestore = getFirestore(),
	now = Date.now(),
): Promise<void> {
	const ref = db.collection(Collections.notificationQueue).doc(queueItemId);
	const item = await claim(db, ref, now);
	if (!item) return;
	if ((item.retryCount ?? 0) > MAX_ATTEMPTS) {
		await finish(ref, NotificationQueueStatus.FAILED, `Tried ${MAX_ATTEMPTS} times`);

		return;
	}

	try {
		const [isExcluded, mayReceive, sections] = await Promise.all([
			isRecipientExcluded(db, item.userId, item),
			mayStillReceive(db, item),
			readSections(db, item),
		]);
		if (isExcluded || !mayReceive || sections.length === 0) {
			await finish(ref, NotificationQueueStatus.SKIPPED, GONE);

			return;
		}
		const emailHtml = (item.emailHtml ?? '').replace(EMAIL_SECTIONS_PLACEHOLDER, () =>
			sections.join(''),
		);
		const results = await routeToChannels({ ...item, emailHtml });
		const failed = results.find(({ success }) => !success);
		if (failed) throw new Error(failed.error ?? 'Not sent');
	} catch (error) {
		logError(error, { operation: 'researchMode.deliverEmail', metadata: { queueItemId } });
		// The hourly run finds it by its time
		await ref.update({ status: NotificationQueueStatus.PENDING, deliverAt: now });

		return;
	}
	await finish(ref, NotificationQueueStatus.SENT);
}

/** Everything the hourly run has to look at: due, or cut off half way. */
export async function deliverDueResearchEmails(
	db: Firestore,
	now: number,
	hasTime: () => boolean = () => true,
): Promise<number> {
	const queue = db.collection(Collections.notificationQueue);
	const [due, processing] = await Promise.all([
		queue
			.where('status', '==', NotificationQueueStatus.PENDING)
			.where('deliverAt', '<=', now)
			.limit(RUN_LIMIT)
			.get(),
		queue
			.where('status', '==', NotificationQueueStatus.PROCESSING)
			.where(FieldPath.documentId(), '>=', RESEARCH_EMAIL_PREFIX)
			.where(FieldPath.documentId(), '<', `${RESEARCH_EMAIL_PREFIX}${ID_PREFIX_END}`)
			.limit(RUN_LIMIT)
			.get(),
	]);
	const ids = [...due.docs, ...processing.docs].map(({ id }) => id).filter(isResearchEmailId);
	for (let start = 0; start < ids.length && hasTime(); start += CONCURRENCY) {
		const group = ids.slice(start, start + CONCURRENCY);
		const results = await Promise.allSettled(group.map((id) => deliverResearchEmail(id, db, now)));
		for (const result of results) {
			if (result.status === 'rejected') {
				logError(result.reason, { operation: 'researchMode.deliverDueEmails' });
			}
		}
	}

	return ids.length;
}
