import {
	type InferOutput,
	array,
	boolean,
	enum_,
	nullable,
	number,
	object,
	optional,
	string,
} from 'valibot';
import { NotificationChannel } from './NotificationChannel';
import { NotificationFrequency } from './NotificationFrequency';
import { NotificationTriggerType } from './NotificationTriggerType';
import { SourceApp } from './SourceApp';

export enum NotificationQueueStatus {
	PENDING = 'pending',
	PROCESSING = 'processing',
	SENT = 'sent',
	FAILED = 'failed',
	SKIPPED = 'skipped',
}

export const NotificationQueueItemSchema = object({
	queueItemId: string(),
	userId: string(),

	// Content
	title: string(),
	body: string(),
	imageUrl: optional(string()),
	/** Pre-rendered rich HTML for the email channel (e.g. the Odyssey digest);
	 *  when present the email sender uses it instead of the plain-text body. */
	emailHtml: optional(string()),
	/** Parts put into `emailHtml` at delivery, each left out if its statement is gone by then. */
	emailSections: optional(array(object({ statementId: string(), html: string() }))),
	/** One-click unsubscribe URL for the email's List-Unsubscribe header —
	 *  the header mail providers reward with better inbox placement. */
	unsubscribeUrl: optional(string()),

	// Routing
	channels: array(enum_(NotificationChannel)),
	sourceApp: enum_(SourceApp),
	targetPath: string(),

	// Scheduling
	deliverAt: nullable(number()),
	frequency: enum_(NotificationFrequency),

	// Context
	triggerType: enum_(NotificationTriggerType),
	statementId: optional(string()),
	parentId: optional(string()),
	topParentId: optional(string()),

	// State
	status: enum_(NotificationQueueStatus),
	processedAt: optional(number()),
	error: optional(string()),
	retryCount: optional(number()),
	createdAt: number(),
});

export type NotificationQueueItem = InferOutput<
	typeof NotificationQueueItemSchema
>;

/** A queue item the channel router can deliver. */
export type RoutableQueueItem = NotificationQueueItem & {
	/** Already resolved by the caller: send to exactly these and look nothing up. */
	pushTokens?: string[];
};

/** The per-question marker that collects new answers for the large-question digest. */
export type LargeQuestionDigestMarker = NotificationQueueItem & {
	firstAuthorUid?: string;
	multipleAuthors?: boolean;
};
