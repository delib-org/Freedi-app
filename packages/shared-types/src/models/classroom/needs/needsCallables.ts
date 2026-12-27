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
	/** A group a student opened has no free place. */
	groupFull: 'group-full',
	/** No group has this code (wrong, old, or its last member left). */
	groupNotFound: 'group-not-found',
} as const;

export type NeedsRefusal = string;

/** A move that happened because time ran out. Sent by the teacher screen at `endsAt`, by phones after a spread, by the sweep. */
export interface ClassNeedsNudgeRequest {
	action: 'nudge';
	mainId: string;
	expectedSeq: number;
}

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
	/** A question a student wrote, off its group's table. `questionId`: the one she saw. */
	| { action: 'hideQuestion'; mainId: string; tableId: string; questionId: string }
	| { action: 'seatAgain'; mainId: string }
	| { action: 'freePen'; mainId: string; tableId: string }
	| { action: 'moveStudent'; mainId: string; uid: string; toTableId: string };

export type ClassNeedsStudentRequest =
	| ClassNeedsNudgeRequest
	/** Groups the students open (`plan.rules.groupsBy`): a new group, into one by its code, out. */
	| { action: 'openGroup'; mainId: string }
	| { action: 'joinGroup'; mainId: string; groupCode: string }
	| { action: 'leaveGroup'; mainId: string }
	| { action: 'sendNeed'; mainId: string; text: string }
	/** For the whole group, in the round the phone saw: a question of the teacher, or one of their own. */
	| { action: 'chooseQuestion'; mainId: string; tableId: string; round: number; key: string }
	| { action: 'askOwnQuestion'; mainId: string; tableId: string; round: number; text: string }
	| { action: 'check'; mainId: string; tableId: string; body: ProposalBody }
	| { action: 'send'; mainId: string; tableId: string; body: ProposalBody }
	| { action: 'claimPen'; mainId: string; tableId: string }
	| { action: 'releasePen'; mainId: string; tableId: string }
	/** The holder's time is over: any phone of the group says so, the server's clock decides. */
	| { action: 'passPen'; mainId: string; tableId: string }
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
	/**
	 * At the comparison: students who have proposals to compare, and those who filled every need.
	 * `waitingUids`: who has proposals and has not filled them all yet. Never what anyone placed.
	 */
	comparing?: { dealt: number; done: number; waitingUids?: string[] };
}

export interface ClassNeedsOk {
	ok: true;
	seq: number;
}
export interface ClassNeedsRefused {
	ok: false;
	reason: NeedsRefusal;
}
export type ClassNeedsResponse = ClassNeedsOk | ClassNeedsRefused;

export interface ClassNeedsCheckOk extends ClassNeedsOk {
	coverage: Coverage;
}
export type ClassNeedsCheckResponse = ClassNeedsCheckOk | ClassNeedsRefused;
