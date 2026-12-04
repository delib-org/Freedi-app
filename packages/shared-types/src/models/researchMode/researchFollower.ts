import { boolean, enum_, InferOutput, number, object, optional, string } from 'valibot';
import { NotificationFrequency } from '../engagement/NotificationFrequency';

/** How often a person wants email about a Research Mode document. Server-only. */
export const ResearchFollowerSchema = object({
	documentId: string(),
	userId: string(),
	/** Instant, daily or none. */
	frequency: enum_(NotificationFrequency),
	/** Not a choice: they follow because they were invited, and only while they are. */
	isAutomatic: optional(boolean()),
	/** Of the emails; the document's when absent. */
	language: optional(string()),
	/** Proves that an unsubscribe link came from an email to this person. */
	unsubscribeToken: string(),
	updatedAt: number(),
});

export type ResearchFollower = InferOutput<typeof ResearchFollowerSchema>;

export function researchFollowerId(documentId: string, userId: string): string {
	return `${documentId}--${userId}`;
}

/** Where `emailHtml` of a research email takes its sections. */
export const EMAIL_SECTIONS_PLACEHOLDER = '<!--sections-->';

/** Every research email in the queue has this id prefix. */
export const RESEARCH_EMAIL_PREFIX = 'research';

/** Queue items of the daily email; they wait for their hour. */
export const RESEARCH_DIGEST_PREFIX = 'researchDigest_';
