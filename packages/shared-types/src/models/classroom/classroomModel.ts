import {
	array,
	boolean,
	InferOutput,
	maxValue,
	minValue,
	nullable,
	number,
	object,
	optional,
	picklist,
	pipe,
	record,
	string,
} from 'valibot';
import { TableGuidingSchema } from './needs/groupQuestion';
import { TablePaceSchema } from './needs/pace';

/**
 * join-class (hybrid physical-digital lesson): data model.
 *
 * Contract shared by apps/join-class (clients) and functions/src/classroom
 * (engine). Field names are the wire format; do not rename them.
 * New fields on existing schemas (subscription, statement settings) are
 * all `optional()` so strict parses of old documents keep passing.
 */

/** Collection holding one doc per table: `classTables/{mainId}--{n}`. */
export const CLASS_TABLES_COLLECTION = 'classTables';

/**
 * Seconds a speaker holds the floor when the lesson sets nothing (IA 25.2):
 * the server writes `speakerEndsAt = now + speakMs` and `speakerMs = speakMs`.
 */
export const DEFAULT_SPEAK_SECONDS = 120;

/** The speaking times the teacher can choose from (plan screen and console). */
export const SPEAK_SECONDS_CHOICES = [30, 60, 90, 120, 180, 240, 300] as const;

/** Turns at Proposals when the lesson sets nothing (IA 25.6): everyone speaks once. */
export const DEFAULT_PROPOSALS_TURNS = 1;

/** The turn counts the teacher can choose from; "another turn" can go past the last. */
export const PROPOSALS_TURNS_CHOICES = [1, 2, 3] as const;

/**
 * How many proposals each author may send (`statementSettings.proposalLimit`): the
 * teacher's setting, 'one' when the lesson sets nothing. The field itself is a plain
 * string on the schema (strict-parse trap): read it through `proposalLimitOf`.
 */
export const CLASS_PROPOSAL_LIMITS = ['one', 'unlimited'] as const;
export type ClassProposalLimit = (typeof CLASS_PROPOSAL_LIMITS)[number];
export const DEFAULT_PROPOSAL_LIMIT: ClassProposalLimit = 'one';

/** Default gate: a proposal must reach this consensus (`votingSettings.threshold`). */
export const DEFAULT_GATE = 0.6;

// >>> allProposals BEGIN
/** "כל ההצעות" (IA 19): proposals a phone gets at a time, picked by Thompson Sampling. */
export const CLASS_BATCH_SIZE = 6;
// >>> allProposals END

/** Slider range of a student's initial side. */
export const SIDE_MIN = 0;
export const SIDE_MAX = 100;

/** side < CAMP_A_BELOW is camp 'a'; side > CAMP_B_ABOVE is camp 'b'; otherwise 'center'. */
export const CAMP_A_BELOW = 40;
export const CAMP_B_ABOVE = 60;

/** decisionSupport range (5-face scale). */
export const SUPPORT_MIN = -1;
export const SUPPORT_MAX = 1;

/**
 * Seats per table ("מקומות בשולחן"): the most people at one table, the same
 * meaning and range as Tables (IA tables-class-bridge 2.2). The teacher chooses
 * MIN_TABLE_SIZE..MAX_TABLE_SIZE; a lesson saved earlier with 2 still runs
 * (STORED_MIN_TABLE_SIZE). A connected lesson reads its number from the registration.
 */
export const MIN_TABLE_SIZE = 3;
export const MAX_TABLE_SIZE = 20;
export const DEFAULT_TABLE_SIZE = 7;
/** The smallest size a stored lesson may carry: lessons saved before the bridge were allowed 2. */
export const STORED_MIN_TABLE_SIZE = 2;

export const TableStepSchema = picklist(['pick', 'talk', 'write', 'rate']);
export type TableStep = InferOutput<typeof TableStepSchema>;

export const WritingModeSchema = picklist(['each', 'table']);
export type WritingMode = InferOutput<typeof WritingModeSchema>;

export const CampSchema = picklist(['a', 'center', 'b']);
export type Camp = InferOutput<typeof CampSchema>;

/** Plenum phase on the challenge question. */
export const RoundPhaseSchema = picklist(['write', 'improve']);
export type RoundPhase = InferOutput<typeof RoundPhaseSchema>;

export const NoDeviceMemberSchema = object({
	id: string(),
	name: string(),
});
export type NoDeviceMember = InferOutput<typeof NoDeviceMemberSchema>;

/**
 * A reserved seat (IA tables-class-bridge 5.4): a registered person seated by
 * the registration who has not opened Class yet. A name only: no uid, no
 * answers. `seatId` is an opaque server id (never the Tables uid); the
 * teacher's "add without a device" passes it to turn the seat into that person.
 */
export const ReservedSeatSchema = object({
	seatId: string(),
	name: string(),
});
export type ReservedSeat = InferOutput<typeof ReservedSeatSchema>;

/** A student without a device has no account: this prefix marks the id `classAddNoDevice` made. */
export const NO_DEVICE_ID_PREFIX = 'nd_';

/** The most no-device students one table takes when the teacher adds one. */
export const MAX_NO_DEVICE_PER_TABLE = 5;

/** Is this author or voter a no-device student (no account: no credits, no pushes, no subscription)? */
export function isNoDeviceId(id: string | null | undefined): boolean {
	return typeof id === 'string' && id.startsWith(NO_DEVICE_ID_PREFIX);
}

export const ClassTableSchema = object({
	/** `${mainId}--${n}` */
	tableId: string(),
	mainId: string(),
	/** 1-based table number */
	n: number(),
	/** Needs game: index into the group-name list of the locale files, so each device reads the name in its own language. Server-written. */
	nameIndex: optional(number()),
	/** Needs game, groups the students open: the four digits that let a phone in. Read by members and the teacher only. Server-written. */
	groupCode: optional(string()),
	/** Needs game: when a member was seated after the deal (ms), by uid. They speak after those who were there. Server-written. */
	seatedAt: optional(record(string(), number())),
	/** Needs game: the questions this group chose to talk about. Server-written. */
	guiding: optional(TableGuidingSchema),
	/** Needs game, 'ownPace': who spoke and who speaks now (needs/pace.ts). Server-written. */
	pace: optional(TablePaceSchema),
	/** Needs game, 'ownPace': the game's `stepEnteredAt` the pen belongs to. Server-written. */
	writerVisit: optional(number()),
	memberUids: array(string()),
	noDeviceMembers: array(NoDeviceMemberSchema),
	step: TableStepSchema,
	/** null = nobody asks yet (a volunteer moment) or an askerless turn. */
	askerUid: nullable(string()),
	/** Round counter; claiming the next turn increments it. */
	turn: number(),
	questionId: optional(string()),
	writingMode: WritingModeSchema,
	/** True after the first send of the turn: the mode can no longer change. */
	writingLocked: boolean(),
	speakerUid: optional(string()),
	/** Server-clock epoch ms at which the current speaker's minute ends. */
	speakerEndsAt: optional(number()),
	/**
	 * Length (ms) of the speaking time now running, written with `speakerEndsAt`
	 * so every device draws the countdown from it and a live change of the
	 * lesson setting never distorts a running turn. Server-written.
	 */
	speakerMs: optional(number()),
	/**
	 * Proposals (IA 25.6): the turn number, 1-based; absent = 1. Kept apart from
	 * `turn` so a back move to Table talk keeps that step's state. At Proposals
	 * `spokenUids` holds who spoke or passed in this turn. Server-written.
	 */
	proposalsTurn: optional(number()),
	spokenUids: array(string()),
	/** Guiding questions already asked at this table. */
	usedQuestionIds: array(string()),
	/**
	 * Tablemates who have asked: added when their turn reaches `talk` (`toTalk`).
	 * Optional, read as [] when missing; server-written only; kept all lesson.
	 */
	askedUids: optional(array(string())),
	/** Passed on asking ("ויתרתי על התור"): count as done, may not ask. Kept all lesson. */
	passedAskingUids: optional(array(string())),
	/** Passed this turn's minute (also in `spokenUids`); cleared with the turn fields. */
	passedSpeakingUids: optional(array(string())),
	/**
	 * Proposals, at `write`: the tablemate who holds the pen (the one student who writes now).
	 * Absent = the pen is free. Server-written; cleared when the table enters write or rate.
	 */
	writerUid: optional(string()),
	/** Needs game: how far into the part (ms) the writer got the pen. See needs/pen.ts. Server-written. */
	writerFromMs: optional(number()),
	/** Proposals, at `write`: tablemates who sent a proposal or passed. Absent = nobody yet. Server-written. */
	writtenUids: optional(array(string())),
	/**
	 * Tablemates who pressed "move on" (the table moves on without the teacher when enough
	 * did, see moveOnLogic.ts). Cleared when the table moves. Server-written.
	 */
	moveOnUids: optional(array(string())),
	/** Copied from the registration: the topic's title. Absent in a one-topic event and in lessons without registration. */
	topic: optional(string()),
	/** Registered people seated here who have not arrived (not counted for turns or "move on"). Server-written. */
	reservedSeats: optional(array(ReservedSeatSchema)),
	updatedAt: number(),
});
export type ClassTable = InferOutput<typeof ClassTableSchema>;

export function classTableId(mainId: string, n: number): string {
	return `${mainId}--${n}`;
}

/** Student side slider value, 0..100 (0 = camp A pole, 100 = camp B pole). */
export const SideValueSchema = pipe(number(), minValue(SIDE_MIN), maxValue(SIDE_MAX));
/** Decision support, -1..+1. */
export const DecisionSupportSchema = pipe(number(), minValue(SUPPORT_MIN), maxValue(SUPPORT_MAX));

/**
 * Class fields on the student's workspace subscription
 * (`statementsSubscribe/{uid}--{mainId}`), spread into StatementSubscriptionSchema.
 * Any signed-in user can read a subscription, so nothing private lives here:
 * the side itself is on `classSides/{uid}--{mainId}` (classSideModel.ts).
 * Student-writable (own doc): sidePickedAt. Server-written: tableId.
 */
export const ClassSubscriptionFieldsSchema = {
	/**
	 * When the student first picked a side (ms). Says THAT they chose, never
	 * WHICH: the teacher's "chose a side" mark. The rules accept it only from the
	 * owner, in the write that leaves a camp on their private side doc.
	 */
	sidePickedAt: optional(number()),
	/**
	 * LEGACY, moved to `classSides` (Trello btMVQMM5). Still parsed so old docs
	 * pass a strict parse; never written by this version; stripped by
	 * functions/scripts/backfillClassSidesPrivate.ts. Do not read them on a client.
	 */
	side: optional(SideValueSchema),
	/** LEGACY, see `side`. */
	camp: optional(CampSchema),
	/** LEGACY, see `side`. */
	decisionSupport: optional(DecisionSupportSchema),
	tableId: optional(string()),
	/** Needs game: the step key the class was at when this student was seated late. Server-written. */
	joinedStepKey: optional(string()),
	/** Needs game: when this phone had the whole game loaded (ms). Student-written, once. */
	needsReadyAt: optional(number()),
	/** IA 22: when the student last opened the replies on their own proposal (ms). Student-written. */
	proposalRepliesReadAt: optional(number()),
	/**
	 * The teacher asked this student for a new name (`classRequestRename` sets it true).
	 * The student's name form stays up until they save a name, which sets it back to false.
	 */
	renameRequested: optional(boolean()),
	/**
	 * Server-written: this device held a registration's seat and the person
	 * opened it on another device (the latest device holds it). The phone shows
	 * "הדיון ממשיך במכשיר אחר"; arriving again (name or link) clears it.
	 */
	seatMovedAt: optional(number()),
};

/**
 * The lesson's connection to a Tables registration (IA tables-class-bridge
 * 5.3), on the main statement's `statementSettings.classRegistration`.
 * Server-written only (classConnectRegistration and the bridge callables).
 */
export const ClassRegistrationSchema = object({
	tableAssignmentId: string(),
	connectedAt: number(),
	/** Connecting took 'side' out of the steps (the registration asks a position); removing puts it back. */
	sideStepRemoved: optional(boolean()),
	/** When the seating was last copied from the registration. Set = the lesson's tables own the seating. */
	seatingCopiedAt: optional(number()),
	/** The registration's seats per table when copied (3..20). Read here, never written to `tableSize`. */
	seatsPerTable: optional(number()),
	/** Registrations a device arrived on (first arrival only; a move to another device does not count). */
	arrivedCount: optional(number()),
	/** People who joined without registration (first join only), capped at CLASS_WALK_INS_MAX. */
	walkInCount: optional(number()),
});
export type ClassRegistration = InferOutput<typeof ClassRegistrationSchema>;

/** IA 22: the longest reply on a proposal, in characters (callable + phone). */
export const CLASS_REPLY_MAX_LENGTH = 200;

/** Who wrote a reply on a proposal: a classmate, the proposal's own author, or the teacher. */
export const ClassReplyRoleSchema = picklist(['class', 'author', 'teacher']);
export type ClassReplyRole = InferOutput<typeof ClassReplyRoleSchema>;

/**
 * Marker on a reply to a proposal (IA 22): a `statement` under the proposal,
 * written ONLY by the `classPostReply` callable (rules refuse a client create).
 * `proposalCreatorId` lets the author's phone keep one listener for every
 * reply to them (the proposal doc already carries the same id).
 */
export const ClassReplyMarkerSchema = object({
	role: ClassReplyRoleSchema,
	proposalCreatorId: string(),
});
export type ClassReplyMarker = InferOutput<typeof ClassReplyMarkerSchema>;

/**
 * Reply fields on a statement (IA 22), spread into StatementSchema. All
 * optional and all server-written (classPostReply / classSetItemHidden):
 * `classReply` on a reply; the counters on the proposal it answers.
 */
export const ClassReplyStatementFieldsSchema = {
	classReply: optional(ClassReplyMarkerSchema),
	/** Visible (not hidden) replies on this proposal. */
	replyCount: optional(number()),
	lastReplyAt: optional(number()),
	/** When the author was last pushed about a reply (dedupe window). */
	replyPushAt: optional(number()),
	/** Pushes sent to the author about this proposal (cap per lesson). */
	replyPushCount: optional(number()),
	/**
	 * Server-written on a student's proposal or reply published while the AI
	 * language check could not answer (model down, unreadable answer): when it
	 * was published, in ms. Asks the teacher to look; it is NOT a verdict on the
	 * student. A later edit that passes the check removes it.
	 */
	classLanguageUncheckedAt: optional(number()),
	/**
	 * Server-written (classEditProposal) when the author rewrites a sent
	 * proposal, in ms. A rating also moves `lastUpdate`, so only this field says
	 * "the text changed": a reply older than it was answered by a newer version.
	 */
	classEditedAt: optional(number()),
};

/** IA 24.3: the longest proposal a student sends, in characters (callables + phone). */
export const CLASS_PROPOSAL_MAX_LENGTH = 280;

/** Collection of the teacher's language flags: `classLanguageFlags/{flagId}` (IA 24.4). */
export const CLASS_LANGUAGE_FLAGS_COLLECTION = 'classLanguageFlags';

/** IA 24.4: refused attempts kept per student per lesson (older ones are trimmed by the server). */
export const CLASS_LANGUAGE_FLAGS_KEPT = 3;

/** IA 24.4: how long a flag (and the attempted text in it) lives, in days (Firestore TTL on `expireAt`). */
export const CLASS_LANGUAGE_FLAG_TTL_DAYS = 30;

/** What a refused attempt was: a proposal (new or edited), a reply, a need, or a group's own question. */
export type ClassLanguageFlagKind = 'proposal' | 'reply' | 'need' | 'question';
/** Any string parses: a picklist here would make a kind added later fail in every deployed reader. */
export const ClassLanguageFlagKindSchema = string();

/**
 * One refused attempt (IA 24.4), a flag for the teacher: NOT a statement. Written
 * ONLY by the classroom callables (Admin SDK); read only by the lesson's admins,
 * who may set `seenAt` and nothing else. `text` is a child's words: never on a
 * projector, a phone, a push, an export or in a log.
 */
export const ClassLanguageFlagSchema = object({
	flagId: string(),
	/** The lesson. */
	mainId: string(),
	/** The student. */
	uid: string(),
	kind: ClassLanguageFlagKindSchema,
	/** The proposal replied to (kind 'reply'), or the proposal being edited. */
	targetId: optional(string()),
	/** The attempted text, capped at the item's maximum length. */
	text: string(),
	/** Which refused attempt of this student in this lesson this is (1, 2, 3, ...). */
	attempt: number(),
	createdAt: number(),
	/** createdAt + CLASS_LANGUAGE_FLAG_TTL_DAYS (the TTL policy deletes the doc). */
	expireAt: number(),
	/** Set by the teacher's "seen". */
	seenAt: optional(number()),
});
export type ClassLanguageFlag = InferOutput<typeof ClassLanguageFlagSchema>;

/** Marker on an option (answer / proposal) written from a table. */
export const ClassTableMarkerSchema = object({
	tableId: string(),
	/** True when one answer was written for the whole table. */
	shared: boolean(),
	/**
	 * memberUids at send time; each gets an auto +1, written by the server with
	 * Join's own evaluation id `${uid}--${optionId}` (one doc per evaluator, so a
	 * later hand rating updates it instead of counting twice). Only uids that
	 * really sit at `tableId` are honoured.
	 */
	coAuthors: array(string()),
	/**
	 * The teacher who entered this proposal for a student without a device. Server-written
	 * only (classPostProposal; the rules refuse it from any client). Shown on the teacher's
	 * screens only, never to students or on the projector.
	 */
	enteredByUid: optional(string()),
});
export type ClassTableMarker = InferOutput<typeof ClassTableMarkerSchema>;

/** Frozen shortlist the class votes on; lives on the challenge question's statementSettings. */
export const ClassBallotSchema = object({
	candidateIds: array(string()),
	frozenAt: number(),
	/**
	 * Set while the teacher has paused the vote: no vote is cast or changed
	 * (rules + client), the votes already cast are kept, and resuming clears it.
	 * Not the same as closing (closedAt), which is final.
	 */
	pausedAt: optional(number()),
	closedAt: optional(number()),
	decisionId: optional(string()),
});
export type ClassBallot = InferOutput<typeof ClassBallotSchema>;

/**
 * How the students' vote screen shows the ballot; the teacher's switches, on
 * the challenge question's statementSettings (one challenge per lesson, so a
 * per-lesson setting). Students only ever see aggregates: the vote counts in
 * the challenge question's `selections{}`, never who voted for what.
 */
// >>> voteSummary BEGIN
/**
 * How the proposals are ordered on the vote screen, one setting for every
 * phone and the projector: 'consensus' (C_p, the default), 'votes' (live) or
 * 'random' (one shared order, seeded by the challenge id).
 */
export const ClassVoteOrderSchema = picklist(['consensus', 'votes', 'random']);
export type ClassVoteOrder = InferOutput<typeof ClassVoteOrderSchema>;
// >>> voteSummary END

export const ClassVoteDisplaySchema = object({
	/**
	 * The whole class sees the vote results (phones, projector, summary). Only
	 * `true` opens them; absent or false = closed, for new and existing lessons
	 * (Trello uVEcfwbB).
	 */
	liveResults: optional(boolean()),
	/**
	 * The whole class sees the Summary's support-by-side bars and verdict
	 * (phones, projector). Only `true` shows them; absent = teacher-only, for
	 * new and existing lessons. Results closed (`liveResults`) always wins
	 * (Trello 89fevjY5).
	 */
	supportShown: optional(boolean()),
	/** Deprecated: old docs only, nobody reads it. Replaced by `order`. */
	sortBySupport: optional(boolean()),
	// >>> voteSummary BEGIN
	/** The order of the proposals for everybody. Absent = 'consensus'. */
	order: optional(ClassVoteOrderSchema),
	// >>> voteSummary END
	/**
	 * Only the proposals whose C_p entered the goal (reached the gate) are on the
	 * vote screen and the projector. Absent or false = all proposals.
	 */
	onlyAboveGate: optional(boolean()),
});
export type ClassVoteDisplay = InferOutput<typeof ClassVoteDisplaySchema>;
