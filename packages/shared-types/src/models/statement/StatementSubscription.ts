import {
	object,
	string,
	number,
	optional,
	array,
	enum_,
	record,
	InferOutput,
	boolean,
} from 'valibot';
import { Creator, CreatorSchema, User, UserSchema } from '../user/User';
import { Role } from '../user/UserSettings';
import { StatementType } from '../TypeEnums';
import { NotificationFrequency } from '../engagement/NotificationFrequency';
import { BranchPreferenceSchema } from '../engagement/EngagementModel';
import { StatementSchema } from './StatementTypes';
import { SimpleStatementSchema } from './SimpleStatement';
import { ClassSubscriptionFieldsSchema } from '../classroom/classroomModel';

export const StatementSubscriptionSchema = object({
	role: enum_(Role),
	userId: string(),
	statementId: string(),
	lastUpdate: number(),
	createdAt: optional(number()),
	statementsSubscribeId: string(),
	statement: SimpleStatementSchema || StatementSchema,
	lastSubStatements:optional(array(SimpleStatementSchema || StatementSchema)),

	// Top-level query fields (promoted from embedded statement for efficient Firestore queries)
	// These are immutable after creation — set once when subscription is created
	parentId: optional(string()),
	statementType: optional(enum_(StatementType)),
	topParentId: optional(string()),
	tokens: optional(array(string())),
	totalSubStatementsRead: optional(number()), // deprecated at 3/8/2024
	lastReadTimestamp: optional(number()), // no longer written (2026-12); old records still carry it
	seenMessageCount: optional(number()), // a top-level statement's descendantMessageCount when this person last opened it; below the top see readMarks
	user: UserSchema || CreatorSchema,
	getInAppNotification: optional(boolean()),
	getEmailNotification: optional(boolean()),
	getPushNotification: optional(boolean()),
	coins: optional(number()), // In fair-Division, the coins the user has in this statement
	inheritedFrom: optional(string()), // set on a host role copied from above: the space or question it came from
	isDocument: optional(boolean()), // Marks this subscription as a Sign document for home page display
	isBookmarked: optional(boolean()), // User bookmark for quick access filtering

	// Engagement system extensions (backwards-compatible)
	notificationFrequency: optional(enum_(NotificationFrequency)), // Default frequency for this discussion
	branchPreferences: optional(record(string(), BranchPreferenceSchema)), // Per-branch overrides keyed by branchStatementId
	mutedUntil: optional(number()), // Snooze this single discussion until epoch-ms; undefined/past = not muted

	// Answer notification choices — live on the person's subscription to a QUESTION.
	// `false` vetoes that event on every channel; true or absent means no veto.
	// Absent also means "never asked", so today's behaviour continues.
	notifyOnReplies: optional(boolean()), // replies in the chat on my answers to this question
	notifyOnNewAnswers: optional(boolean()), // new answers added to this question
	// "Everything" on a QUESTION: new answers and every reply in it; both choices above are then ignored.
	notifyOnAllReplies: optional(boolean()),
	// On a QUESTION: coming in created this record and the person has not chosen a level yet,
	// so nothing is sent about the question itself. Any choice removes it; hosts ignore it.
	notifyNotChosen: optional(boolean()),
	notifyPromptClosedAt: optional(number()), // epoch-ms the first-answer prompt was closed; marks "asked"

	// Join app — marks this subscription so the corresponding top-level
	// statement appears on the join app's Main page list. `openedInJoin` is
	// the epoch-ms when the user last created/opened it from join; presence
	// (>0) is the membership flag. `joinOrder` carries the user's manual
	// drag-to-reorder position; lower values render first, undefined falls
	// back to `openedInJoin` desc.
	openedInJoin: optional(number()),
	joinOrder: optional(number()),
	// join-class — the same idea for the classroom app: epoch-ms when the
	// teacher last created/opened this lesson there. Kept apart from
	// `openedInJoin` so a Join workspace never shows up as a lesson (and the
	// other way round). Presence (>0) lists the lesson on the teacher's home.
	openedInClass: optional(number()),

	// WizCol Studio — consultant tenant of the subscribed statement, copied
	// onto materialized org-admin subscriptions so an org's roster can be
	// queried without joining through /statements.
	organizationId: optional(string()),

	// join-class: sidePickedAt (student-written), tableId (server-written); side / camp /
	// decisionSupport are LEGACY here, the side lives on classSides (owner-only)
	...ClassSubscriptionFieldsSchema,
});
 
export type StatementSubscription = InferOutput<
	typeof StatementSubscriptionSchema
>;

export function getStatementSubscriptionId(
	statementId: string,
	user: User | Creator
): string | undefined {
	return `${user.uid}--${statementId}`;
}

export const StatementViewSchema = object({
	statementId: string(),
	userId: string(),
	viewed: number(),
	lastViewed: number(),
	parentDocumentId: string(),
});

export type StatementView = InferOutput<typeof StatementViewSchema>;

export const WaitingMemberSchema = object({
	// Spread all properties from the original schema
	...StatementSubscriptionSchema.entries,

	// Legacy entries named one admin; entries written since the N×M fix carry
	// every admin of the top parent (fn_subscriptions). Both are optional so an
	// entry of either shape parses.
	adminId: optional(string()),
	adminIds: optional(array(string())),
});

export type WaitingMember = InferOutput<
	typeof WaitingMemberSchema
> 