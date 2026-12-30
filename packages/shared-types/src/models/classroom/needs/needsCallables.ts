import type { ProposalBody } from './proposalBody';
import type { Coverage } from './needsDocs';

/**
 * Needs game: the callables' contract (architecture 1.2, 3.2, 3.3). Functions:
 * `fn_classNeedsTeacher` (lesson admins), `fn_classNeedsStudent`, `fn_classNeedsStage`
 * (the teacher screen's polled numbers) and `fn_classNeedsSweep` (scheduled, no request).
 * The client sends what it saw (`expectedSeq`); the server decides from the game doc.
 */

/** Why a call was refused. Plain strings, so a newer server never breaks an older client. */
export const NEEDS_REFUSAL = {
	noGroups: 'no-groups',
	noClassNeeds: 'no-class-needs',
	tooFewProposals: 'too-few-proposals',
	noComparison: 'no-comparison',
	notLive: 'not-live',
	notNow: 'not-now',
	tooLong: 'too-long',
	empty: 'empty',
	language: 'language',
	unplanned: 'plan-not-ready',
	/** A group already writes its proposal, so the class is not divided again. */
	groupsWrite: 'groups-write',
	/** Another member holds the pen. */
	penTaken: 'pen-taken',
	/** The AI gave no answer: the group sends without a check. */
	checkFailed: 'check-failed',
	/** The class already has as many needs as fit. */
	needsFull: 'needs-full',
	/** Another member chose the group's question first. */
	questionTaken: 'question-taken',
	/** The group already talked about this question. */
	questionUsed: 'question-used',
	/** The teacher lets groups choose only from the planned questions. */
	ownQuestionsOff: 'own-questions-off',
	/** The proposal is not in this student's hand (never handed out, hidden, or its text changed). */
	notInHand: 'not-in-hand',
	/** A face came before the proposal could have been read. */
	tooSoon: 'too-soon',
	/** A missing need is marked only after the face. */
	rateFirst: 'rate-first',
	/** A group a student opened has no free place. */
	groupFull: 'group-full',
	/** No group has this code (wrong, old, or its last member left). */
	groupNotFound: 'group-not-found',
	/** Another student of the lesson has this name. */
	nameTaken: 'name-taken',
	/** A student who is not seated yet asks to return, before there are groups: join as usual. */
	noGroupsYet: 'no-groups-yet',
	/** A student without a name is not seated. */
	noName: 'no-name',
	/** Nobody in the game to move from or to. */
	noMatch: 'no-match',
	/** Another member of the group speaks. */
	floorTaken: 'floor-taken',
	/** The proposal's text changed since the teacher read it. */
	textChanged: 'text-changed',
	/** The rating is ending: the earlier text is what counts. */
	tooLate: 'too-late',
	/** A joke or nonsense: the AI keeps it out, and nobody else sees it. */
	joke: 'joke',
	/** A solution, or words with no need in them: the student gets advice and writes again. */
	notANeed: 'not-a-need',
} as const;

export type NeedsRefusal = string;

/** Why a text is not a need. */
export const NOT_A_NEED = { solution: 'solution', unclear: 'unclear' } as const;
/** After this many times of advice the student's own words go in: nobody is stuck. */
export const NEED_ADVICE_MAX = 2;

/** A move that happened because time ran out. Sent by the teacher screen at `endsAt`, by phones after a spread, by the sweep. */
export interface ClassNeedsNudgeRequest {
	action: 'nudge';
	mainId: string;
	expectedSeq: number;
}

/** One text the teacher approves: the one she read, by its hash. */
export interface ProposalToApprove {
	tableId: string;
	hash: string;
}

export type ApproveProposalsChoice = { items: ProposalToApprove[] } | { passed: true };

export type ClassNeedsTeacherRequest =
	| ClassNeedsNudgeRequest
	| { action: 'start'; mainId: string }
	| { action: 'stopClock'; mainId: string }
	| { action: 'runClock'; mainId: string }
	| { action: 'addMinute'; mainId: string }
	/** `expectedSeq` is what she saw: a second tap on a step she already reached does not restart it. */
	| { action: 'goTo'; mainId: string; stepIndex: number; expectedSeq: number }
	| { action: 'openPart'; mainId: string; expectedSeq: number }
	| { action: 'mixAgain'; mainId: string }
	| { action: 'pickNeedsByHand'; mainId: string; rawNeedIds: string[] }
	| { action: 'editNeed'; mainId: string; needId: string; text: string }
	/** Takes one student's sentence out of the need it joined, as a need of its own. */
	| { action: 'splitNeed'; mainId: string; rawNeedId: string }
	/** Nobody wrote, or the mix failed: the class writes for another round of the clock. */
	| { action: 'writeMore'; mainId: string }
	| { action: 'showVideo'; mainId: string; videoIndex: number }
	| { action: 'hideProposal'; mainId: string; tableId: string; hidden: boolean }
	/** The next place of the podium. The place she sees on the button, so a double press opens one. */
	| { action: 'revealPlace'; mainId: string; place: number }
	/** A question a student wrote, off its group's table. `questionId`: the one she saw. */
	| { action: 'hideQuestion'; mainId: string; tableId: string; questionId: string }
	| { action: 'seatAgain'; mainId: string }
	| { action: 'freePen'; mainId: string; tableId: string }
	| { action: 'moveStudent'; mainId: string; uid: string; toTableId: string }
	| { action: 'renameStudent'; mainId: string; uid: string; name: string }
	/** Two identities of one student: everything moves from `heldUid` to `fromUid`, the one she uses now. */
	| { action: 'joinIdentities'; mainId: string; fromUid: string; heldUid: string }
	/** 'teacherCheck' games: these texts, or (`passed`) every undecided one that passed, and rating starts. */
	| ({ action: 'approveProposals'; mainId: string } & ApproveProposalsChoice)
	| { action: 'returnProposal'; mainId: string; tableId: string; hash: string };

export type ClassNeedsStudentRequest =
	| ClassNeedsNudgeRequest
	/** Groups the students open (`plan.rules.groupsBy`): a new group, into one by its code, out. */
	| { action: 'openGroup'; mainId: string }
	| { action: 'joinGroup'; mainId: string; groupCode: string }
	| { action: 'leaveGroup'; mainId: string }
	/** `advised`: how many times this student was already told that the text is not a need. */
	| { action: 'sendNeed'; mainId: string; text: string; advised?: number }
	/** Not yet seated: "I was already in this game", under this name. The teacher decides. */
	| { action: 'askReturn'; mainId: string; name: string }
	/** 'ownPace' games (pace.ts): `partIndex` is the part of the step the group is at on this phone. */
	| { action: 'takeFloor'; mainId: string; tableId: string; partIndex: number }
	| { action: 'endTurn'; mainId: string; tableId: string; partIndex: number }
	| { action: 'skipTurn'; mainId: string; tableId: string; partIndex: number }
	/** For the whole group, in the round the phone saw: a question of the teacher, or one of their own. */
	| { action: 'chooseQuestion'; mainId: string; tableId: string; round: number; key: string }
	| { action: 'askOwnQuestion'; mainId: string; tableId: string; round: number; text: string }
	| { action: 'check'; mainId: string; tableId: string; body: ProposalBody }
	| { action: 'send'; mainId: string; tableId: string; body: ProposalBody }
	| { action: 'claimPen'; mainId: string; tableId: string }
	| { action: 'releasePen'; mainId: string; tableId: string }
	/** The holder's time is over: any phone of the group says so, the server's clock decides. */
	| { action: 'passPen'; mainId: string; tableId: string }
	/** Rating: hand me a set. The first one, or more once every proposal in hand has a face. */
	| { action: 'rateSet'; mainId: string }
	/** Rating: my face for a proposal in my hand. `value` is one of -1, -0.5, 0, 0.5, 1. */
	| { action: 'rate'; mainId: string; key: string; value: number }
	/** Rating, first part only, after the face: the need this proposal misses, or 'none'. */
	| { action: 'markMissing'; mainId: string; key: string; needId: string }
	/** Rating, first part only, after the face: what would make it better. An empty text takes it back. */
	| { action: 'comment'; mainId: string; key: string; text: string }
	/** A latecomer: the mix key through the seam (a side, 0..100), and the three needs when the board exists. */
	| { action: 'lateJoin'; mainId: string; side?: number; ranked?: string[] };

export interface ClassNeedsStageRequest {
	mainId: string;
}

/**
 * Live class numbers for the teacher screen that no document of hers holds. Counts, and who
 * finished picking: never what a student picked or placed, and never a side.
 */
export interface ClassNeedsStageResponse {
	seq: number;
	/** Students who picked all the needs they may pick. */
	picked: number;
	/** At the pick: who they are, so the stage can name those it waits for. */
	pickedUids?: string[];
	/** Students whose picks count, full or not. */
	picking: number;
	/** At the pick: who they are, so her private page can name who has not started. */
	pickingUids?: string[];
	/**
	 * At the comparison: students who have proposals to compare, and those who filled every need.
	 * `waitingUids`: who has proposals and has not filled them all yet. Never what anyone placed.
	 */
	comparing?: { dealt: number; done: number; waitingUids?: string[] };
	/** At the rating step (all its parts). */
	rating?: ClassNeedsRatingStage;
}

/**
 * The rating as the teacher's screen may know it: who finished, how many ratings, never a face.
 * `ratingsByTable` is for her private pages (the group sheet, "what they wrote"), not for the stage.
 */
export interface ClassNeedsRatingStage {
	/** The rating part the first-set numbers are about: 1, or 2 from the improve part on. */
	round: number;
	/** Seated students: who is expected to rate. */
	studentUids: string[];
	/** Who finished their first set of this round. */
	doneUids: string[];
	/** Who gave at least one face in this round. */
	startedUids?: string[];
	/** The fewest ratings any proposal in play has. */
	fewestRatings: number;
	/** tableId -> ratings of the group's current text. Only proposals in play. */
	ratingsByTable: Record<string, number>;
	/** Students who gave one and the same face to five proposals or more. A number, no names. */
	sameFace: number;
	/** From the improve part on: groups whose proposal the class rated, and how many of them sent a new text. */
	improving?: { groups: number; sentNew: number };
}

export interface ClassNeedsOk {
	ok: true;
	seq: number;
}
/** `approveProposals`: how many were approved, and the groups whose text changed meanwhile ('text-changed'). */
export interface ClassNeedsApproveOk extends ClassNeedsOk {
	approved: number;
	changed: string[];
}
export type ClassNeedsApproveResponse = ClassNeedsApproveOk | ClassNeedsRefused;

export interface ClassNeedsRefused {
	ok: false;
	reason: NeedsRefusal;
	/** 'language' and 'joke': the words of the student's own text to mark, as they stand in it. */
	words?: string[];
	/** 'not-a-need': what the text is (NOT_A_NEED), and a need the student may take or change. */
	kind?: string;
	suggestion?: string;
}
export type ClassNeedsResponse = ClassNeedsOk | ClassNeedsRefused;

/** Games that rate: what the entry check said of the text just sent ('ok' | 'returned' | 'unchecked'). */
export interface ClassNeedsSendOk extends ClassNeedsOk {
	entry?: string;
}

/** A set was asked for. `dealt` 0: the hand still holds a proposal without a face, or none is left. */
export interface ClassNeedsSetOk extends ClassNeedsOk {
	dealt: number;
	left: number;
}
export type ClassNeedsSetResponse = ClassNeedsSetOk | ClassNeedsRefused;

export interface ClassNeedsCheckOk extends ClassNeedsOk {
	coverage: Coverage;
}
export type ClassNeedsCheckResponse = ClassNeedsCheckOk | ClassNeedsRefused;
