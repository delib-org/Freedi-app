import type { ClassGame, ClassPlan } from './classPlanModel';
import type { TableStep, WritingMode } from './classroomModel';

/**
 * Wire contracts of the join-class callables (region me-west1, App Check).
 * Clients (apps/join-class/src/lib/classroom/api.ts) and functions
 * (functions/src/classroom) both import these; drift is a compile error.
 * Actor rules: admin of the workspace unless stated otherwise.
 */

/** `classAssignTables` (admin). Round-robin by camp; re-running replaces tables only with `replace: true`. */
export interface ClassAssignTablesRequest {
	mainId: string;
	/**
	 * Only a fallback for a lesson that has no saved size: the lesson's own
	 * `statementSettings.tableSize` always wins (tableSizeOf). Whole number in
	 * MIN_TABLE_SIZE..MAX_TABLE_SIZE (3..20): the most at one table. A lesson
	 * connected to a registration is refused (reason `registration-connected`):
	 * its tables come from classCopySeating.
	 */
	tableSize?: number;
	replace?: boolean;
}
export interface ClassAssignTablesResponse {
	tables: number;
	placed: number;
}

/** `classMoveStudent` (admin). `toTable: null` unseats the student. */
export interface ClassMoveStudentRequest {
	mainId: string;
	uid: string;
	toTable: number | null;
}
export interface ClassMoveStudentResponse {
	ok: true;
}

/**
 * `classRequestRename` (admin). Asks one student for a new name: their phone opens a
 * name form that blocks the screen until they answer (`renameRequested` on their subscription).
 */
export interface ClassRequestRenameRequest {
	mainId: string;
	uid: string;
}
export interface ClassRequestRenameResponse {
	ok: true;
}

/** The longest name a student can take in a lesson. */
export const STUDENT_NAME_MAX_LENGTH = 60;
/** `{mainId}--{encoded name key}`: who took a name in a lesson. Server only, no client access. */
export const CLASS_NAME_CLAIMS_COLLECTION = 'classNameClaims';

/**
 * `classSaveName` (a member of the lesson, for themselves). Sets the name the class sees, when
 * there is none yet or the teacher asked for a new one. Refused with reason `name-taken` when
 * another active student of the same lesson has it (compared by tableAssignmentNameKey). The
 * refusal never says who.
 */
export interface ClassSaveNameRequest {
	mainId: string;
	name: string;
	/** A student who has a name fixes it, while the lesson is live ('name-taken', 'not-live'). */
	change?: boolean;
}
export interface ClassSaveNameResponse {
	/** The name as saved (trimmed, single spaces). */
	name: string;
}

/**
 * `classAddNoDevice` (admin). Adds a named student without a phone to table `n`.
 * With `seatId` (a reserved seat of a connected lesson, IA tables-class-bridge
 * 5.4) the registered person arrives without a phone: that seat becomes them,
 * under the registration's name, and `name` is not needed. Refused with
 * reason `seat-taken` when the seat is no longer reserved.
 */
export interface ClassAddNoDeviceRequest {
	mainId: string;
	n: number;
	name?: string;
	seatId?: string;
}
export interface ClassAddNoDeviceResponse {
	id: string;
}

/** `classTableStep` (actor = the table's asker or an admin). A timer ending never advances anything. */
export type ClassTableAction =
	| { action: 'pickQuestion'; questionId: string }
	| { action: 'toTalk' }
	/** Table talk: the teacher only; `uid` may be a no-device member id. Proposals: asker/member as before. */
	| { action: 'nextSpeaker'; uid: string }
	| { action: 'toWrite' }
	| { action: 'setWritingMode'; mode: WritingMode }
	| { action: 'toRate' }
	/**
	 * `fromTurn`: the turn the claimer saw; a claim that arrives after the table moved on is refused.
	 * Required for a member's claim (the engine refuses one without it); a teacher's need not send it.
	 */
	| { action: 'nextTurn'; fromTurn?: number }
	/**
	 * Table talk (IA 16 rev 3): "I want to start". One transaction: the caller becomes the asker,
	 * `questionId` is locked for the table and the step moves to talk. `fromTurn` is the turn the
	 * claimer saw (required). First write wins.
	 */
	| { action: 'claimTurn'; fromTurn: number; questionId: string }
	/** Table talk: "I want to answer". Takes the floor for the lesson's speaking time when nobody holds it. */
	| { action: 'claimSpeaker' }
	/** Table talk: end one's own minute early (the speaker, or an admin). */
	| { action: 'finishSpeaking' }
	| { action: 'passAsker'; uid: string }
	/** Pass on asking: a member for themselves, or an admin naming `uid`. */
	| { action: 'passAsking'; uid?: string }
	/**
	 * Pass answering. Table talk: a member for themselves before speaking, or an admin naming `uid`
	 * (also ends a running minute as passed). Proposals: the speaker, the asker or an admin end the
	 * running minute; a seated member who has not spoken this turn passes their turn (IA 25.6).
	 */
	| { action: 'passSpeaking'; uid?: string }
	/**
	 * Proposals, at write: "I want to write". Takes the table's one pen when it is free; the first
	 * tap wins, a tap that loses the race is refused as `pen-taken` (not an error for the phone).
	 */
	| { action: 'claimPen' }
	/**
	 * Proposals, at write: the pen holder gives the pen back without sending or passing (they left
	 * the screen). They have not written yet, so they may take it again. Refused as `no-pen` for
	 * anyone else.
	 */
	| { action: 'releasePen' }
	/**
	 * Proposals, at write: pass writing (a member for themselves, or an admin naming `uid`, which
	 * also frees a stuck pen). Counts as written; when every tablemate with a phone wrote or passed,
	 * the table moves to rate.
	 */
	| { action: 'passWriting'; uid?: string }
	/**
	 * "Move on" (a seated tablemate): a toggle of the caller's press. When enough tablemates
	 * pressed (2; all of a table of fewer than 3) the table moves on: Table talk marks everyone
	 * who has not answered as passed (the table is choosing again); Proposals talk moves the
	 * table to write. Presses reset when the table moves. `fromTurn` / `fromProposalsTurn` are the
	 * turns the tapper saw: a tap that arrives after the table moved to another turn is ignored.
	 */
	| { action: 'moveOn'; fromTurn?: number; fromProposalsTurn?: number }
	/**
	 * Proposals (IA 25.6, admin only), while the table talks: open the next turn now:
	 * `proposalsTurn + 1`, `spokenUids = []`, the speaker cleared. The table's maximum grows
	 * with it, so a done table re-opens. `fromTurn` is the turn the teacher saw: a tap that
	 * arrives after the table already moved on is a no-op (a double tap advances once).
	 */
	| { action: 'nextProposalsTurn'; fromTurn?: number };

export type ClassTableStepRequest = { tableId: string } & ClassTableAction;
export interface ClassTableStepResponse {
	step: TableStep;
	turn: number;
}

/**
 * `classAllTablesTo` (admin). A move to `talk` starts the speakers afresh: at
 * Proposals it sets `proposalsTurn = 1` (entering the step), or with `newTurn`
 * opens the next turn at every table ("another turn, all tables", IA 25.6).
 * `fromTurns` (tableId -> the turn the console saw) makes `newTurn` idempotent:
 * a table whose turn moved on since is skipped, so a double tap or two consoles
 * advance each table once. `updated` counts the tables advanced.
 */
export interface ClassAllTablesToRequest {
	mainId: string;
	step: TableStep;
	newTurn?: boolean;
	fromTurns?: Record<string, number>;
}
export interface ClassAllTablesToResponse {
	updated: number;
}

/** `classFreezeBallot` (admin). Candidates: options above the gate, else the top N. */
export interface ClassFreezeBallotRequest {
	mainId: string;
	topN?: number;
}
export interface ClassFreezeBallotResponse {
	candidateIds: string[];
	frozenAt: number;
}

/**
 * `classPauseBallot` (admin). `paused: true` sets ballot.pausedAt (votes are
 * locked, nobody votes or changes a vote); `false` clears it and voting goes
 * on with the same votes. Refused before the ballot is open and after it is
 * closed. Same-target repeats are no-ops.
 */
export interface ClassPauseBallotRequest {
	mainId: string;
	paused: boolean;
}
export interface ClassPauseBallotResponse {
	pausedAt: number | null;
}

/** `classCloseBallot` (admin). Writes ballot.closedAt and ballot.decisionId (see decideBallot). */
export interface ClassCloseBallotRequest {
	mainId: string;
}
export interface ClassCloseBallotResponse {
	decisionId: string | null;
	closedAt: number;
}

/**
 * `classEnterTableTalk` (admin). Called right after the lesson moves to Table talk:
 * every table starts the step clean (step 'talk', no pen, no speaker). `proposalsTurn`
 * and `spokenUids` are left alone. `reset` counts the tables.
 */
export interface ClassEnterTableTalkRequest {
	mainId: string;
}
export interface ClassEnterTableTalkResponse {
	reset: number;
}

/**
 * `classResetTurns` (admin, IA 18.4). Table talk only. No `n` = every table of the
 * lesson. Gives the turns back (asker, asked, passed, used questions, speaker);
 * members, answers and ratings stay.
 */
export interface ClassResetTurnsRequest {
	mainId: string;
	n?: number;
}
export interface ClassResetTurnsResponse {
	reset: number;
}

/**
 * `classResetVote` (admin, IA 18.4). Deletes every vote, the tally and the decision;
 * the same candidates stay on the ballot, ready to vote again. Refused while the
 * vote is running.
 */
export interface ClassResetVoteRequest {
	mainId: string;
}
export interface ClassResetVoteResponse {
	votesDeleted: number;
}

/**
 * `classSetItemHidden` (admin, IA 18.4). Hides or restores one answer, proposal,
 * table question or reply on a proposal (IA 22: moves the proposal's
 * replyCount). Hiding a candidate on an open ballot also takes it off the
 * ballot and turns its votes into `none`.
 */
export interface ClassSetItemHiddenRequest {
	mainId: string;
	statementId: string;
	hidden: boolean;
}
export interface ClassSetItemHiddenResponse {
	hidden: boolean;
	/** Votes turned into `none` because the item left an open ballot. */
	votesWithdrawn: number;
}

/**
 * `classPostReply` (a member of the lesson, or its teacher; IA 22). Writes one
 * reply under a proposal of the lesson's challenge question, after the AI
 * language check (skipped for the teacher). `replyId` is chosen by the client
 * so a retry after a dropped answer never posts twice. A refused text answers
 * `{ ok: false, reason: 'language' }` (no error) and nothing is written.
 */
export interface ClassPostReplyRequest {
	mainId: string;
	proposalId: string;
	replyId: string;
	text: string;
}
export type ClassPostReplyResponse =
	| { ok: true; replyId: string }
	| { ok: false; reason: 'language' };

/**
 * `classPostProposal` (a student of the lesson; IA 24.3): a proposal under the
 * challenge question, written by the server after the AI language check, so the
 * check cannot be skipped. `proposalId` is chosen by the client so a retry after a
 * dropped answer never posts twice. Refused words answer `{ ok: false, reason:
 * 'language' }` (no error): nothing is written and the teacher is flagged. How many
 * an author may send is the lesson's `proposalLimit`.
 *
 * `forStudentId` (the lesson's teacher only): the proposal is written for this
 * student without a device, who must sit at a table of this lesson. No name is
 * stored on it: every phone loads proposals, and only the teacher's screens can
 * read the tables that hold the name.
 */
export interface ClassPostProposalRequest {
	mainId: string;
	proposalId: string;
	text: string;
	forStudentId?: string;
}
export type ClassPostProposalResponse =
	| { ok: true; proposalId: string }
	| { ok: false; reason: 'language' };

/**
 * `classCastVoteFor` (the lesson's teacher only): cast or move the vote of one student
 * without a device, who must sit at a table of this lesson. `votes/{forStudentId}--{challengeId}`,
 * tallied by the same trigger as any vote. Takes votes only while the ballot takes anyone's:
 * frozen, not paused, not closed, the lesson not held, `optionId` a candidate or 'none'.
 */
export interface ClassCastVoteForRequest {
	mainId: string;
	forStudentId: string;
	optionId: string;
}
export interface ClassCastVoteForResponse {
	ok: true;
	statementId: string;
}

/** `classEditProposal` (the proposal's writer, until the ballot is frozen; IA 24.3). Same check as a new proposal. */
export interface ClassEditProposalRequest {
	mainId: string;
	proposalId: string;
	text: string;
}
export type ClassEditProposalResponse =
	| { ok: true; proposalId: string }
	| { ok: false; reason: 'language' };

/**
 * `classSetLessonStatus` (admin). The lesson's status moves live <-> paused,
 * live/paused/open -> ended or open, ended -> live. Same-target repeats are
 * no-ops (a retry after a dropped reply is safe); any other move answers
 * failed-precondition. 'resume' shifts every table's speakerEndsAt by the
 * pause length.
 */
export type LessonStatusAction = 'pause' | 'resume' | 'end' | 'keepOpen' | 'reopen';
export interface ClassSetLessonStatusRequest {
	mainId: string;
	action: LessonStatusAction;
}
export interface ClassSetLessonStatusResponse {
	status: 'live' | 'paused' | 'open' | 'ended';
	statusAt: number;
}

/**
 * `classSetLessonRemoved` (admin). Removes a lesson from the teacher's lists, or
 * restores it: sets or clears `statementSettings.lessonRemovedAt`. Never deletes.
 * Refused while the lesson is live, paused or open, or has started. Repeats are no-ops.
 */
export interface ClassSetLessonRemovedRequest {
	mainId: string;
	removed: boolean;
}
export interface ClassSetLessonRemovedResponse {
	removed: boolean;
	/** When it was removed (ms); absent after a restore. */
	removedAt?: number;
}

/**
 * `classDeleteRemoved` (owner of a plan or game, creator of a lesson). Deletes for good
 * something that is already on the teacher's removed list (docs/ia/join-class-remove-lessons.md 11).
 * The server checks every rule itself:
 *  - only an item that is already removed;
 *  - a plan or game only when no lessons still belong to it;
 *  - a lesson never while it is live, paused or open;
 *  - a lesson takes everything the students wrote and rated in it.
 * With `force` (docs/ia/join-class-remove-lessons.md 12) the first three no longer apply: a
 * lesson goes in any state, archived or not, old lessons too, and a plan takes all its lessons
 * with it. Who may delete never changes: the plan's owner, the lesson's creator; a plan with a
 * lesson another teacher made is refused before anything goes.
 * Safe to repeat: a delete that stopped half-way is finished by the same call, and a repeat
 * after it finished answers `deleted: true` too.
 */
export type ClassDeleteRemovedRequest =
	| { kind: 'plan'; planId: string; force?: boolean }
	| { kind: 'game'; planId: string; gameId: string }
	| { kind: 'lesson'; mainId: string; force?: boolean };
export interface ClassDeleteRemovedResponse {
	deleted: true;
	kind: ClassDeleteRemovedRequest['kind'];
}
/** Why `classDeleteRemoved` refused (HttpsError `details.reason`). */
export const CLASS_DELETE_REFUSALS = {
	/** The item is not on the removed list. */
	notRemoved: 'not-removed',
	/** A plan or game that still has lessons. */
	hasLessons: 'has-lessons',
	/** A lesson that is live, paused or open. */
	lessonRunning: 'lesson-running',
	/** An old lesson (made before plans): it can be removed and restored, never deleted for good. */
	notDeletable: 'not-deletable',
	/** A forced plan delete: another teacher made a lesson from this plan. */
	othersLessons: 'others-lessons',
} as const;
export type ClassDeleteRefusal = (typeof CLASS_DELETE_REFUSALS)[keyof typeof CLASS_DELETE_REFUSALS];

/**
 * `classCloneLesson` (admin of the source). A new lesson with the source's plan:
 * questions (text, role, hint, order), intro paragraphs, intro videos, side
 * names, lesson language. Never the class work (students, tables, answers,
 * ballot, progress). `newMainId` is made by the client and kept while its form
 * is open: a repeat with the same id returns the same lesson (`reused: true`).
 */
export interface ClassCloneLessonRequest {
	sourceMainId: string;
	newMainId: string;
	/** Name of the new lesson; the source's title when omitted. */
	title?: string;
}
export interface ClassCloneLessonResponse {
	mainId: string;
	classCode: string;
	reused: boolean;
	/** The home the new lesson sits under (the caller's teacher home `jcTeacher_{uid}`). */
	homeId?: string;
}

/**
 * `classStartLesson` (owner of the plan, or any teacher when a system admin owns it; a teacher of the class when `classId` is set).
 * Plays a prepared game with a class: ensures the home (`jcClass_{classId}`, or
 * `jcTeacher_{uid}` when `classId` is null), builds the lesson from the game's snapshot
 * under it, and gives it a class code, all in one transaction. `newMainId` is made by the
 * client and kept while its form is open: a repeat with the same id returns the same
 * lesson (`reused: true`). The lesson starts live at Waiting.
 */
export interface ClassStartLessonRequest {
	planId: string;
	gameId: string;
	/** An `agoraClasses` id the caller teaches (active only), or null for "no class". */
	classId: string | null;
	newMainId: string;
	/**
	 * A whole name for the lesson, as older clients send it (trimmed and capped server-side).
	 * Without it the server composes "<plan> - <class> - <extraTitle>".
	 */
	lessonName?: string;
	/**
	 * The name of a class of the teacher's own ("ט3"), used only when `classId` is null: the
	 * lesson sits under her teacher home and carries this name, which groups her lessons.
	 */
	className?: string;
	/** An extra title added to the composed name ("שיעור 2"); optional. */
	extraTitle?: string;
}
export interface ClassStartLessonResponse {
	mainId: string;
	classCode: string;
	homeId: string;
	reused: boolean;
}

/**
 * `classSnapshotGame` (admin of the source lesson, owner of the plan). Turns a
 * lesson's questions and settings into a new game doc
 * `classPlans/{planId}/games/{newGameId}`. When `planId === sourceMainId` and the plan
 * does not exist yet, the plan is created from the lesson (an old lesson becomes a plan
 * of its own). A repeat with the same `newGameId` returns the same game (`reused: true`).
 */
export interface ClassSnapshotGameRequest {
	sourceMainId: string;
	planId: string;
	newGameId: string;
	/** The game's title; the lesson's title when omitted. */
	title?: string;
}
export interface ClassSnapshotGameResponse {
	planId: string;
	gameId: string;
	reused: boolean;
}

/**
 * `classPlanCover` (owner of the plan). 'paint' makes one AI picture for the plan's card from the
 * teacher's own question and title (never student text) and replaces the old one; 'remove' takes
 * the picture off. Refusals carry `details.reason`: 'cover-limit' (the day's pictures are used up),
 * 'cover-refused' (the question cannot be illustrated), 'not-configured'.
 */
export type ClassPlanCoverAction = 'paint' | 'remove';
export interface ClassPlanCoverRequest {
	planId: string;
	action: ClassPlanCoverAction;
}
export interface ClassPlanCoverResponse {
	/** The new picture's URL; absent after a remove. */
	coverUrl?: string;
	/** Pictures this plan may still get today (after a paint). */
	remainingToday?: number;
}

/**
 * `classPlanLibrary` (any teacher account): the plans of the system admins, for every teacher to
 * start a game from or to copy. Without who made them, without archived ones and without the caller's own.
 */
export type ClassLibraryGame = Pick<ClassGame, 'gameId' | 'title' | 'order' | 'snapshot'>;
export interface ClassLibraryPlan
	extends Pick<ClassPlan, 'planId' | 'title' | 'lastUpdate' | 'coverUrl'> {
	games: ClassLibraryGame[];
}
export interface ClassPlanLibraryResponse {
	plans: ClassLibraryPlan[];
}
