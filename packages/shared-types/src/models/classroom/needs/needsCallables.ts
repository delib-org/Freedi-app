import type { ClassNeed } from './classNeed';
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
	| { action: 'showVideo'; mainId: string; videoIndex: number }
	| { action: 'hideProposal'; mainId: string; tableId: string; hidden: boolean }
	| { action: 'seatAgain'; mainId: string }
	| { action: 'freePen'; mainId: string; tableId: string }
	| { action: 'moveStudent'; mainId: string; uid: string; toTableId: string };

export type ClassNeedsStudentRequest =
	| ClassNeedsNudgeRequest
	| { action: 'sendNeed'; mainId: string; text: string }
	| { action: 'check'; mainId: string; tableId: string; body: ProposalBody }
	| { action: 'send'; mainId: string; tableId: string; body: ProposalBody }
	| { action: 'claimPen'; mainId: string; tableId: string }
	| { action: 'releasePen'; mainId: string; tableId: string }
	/** A latecomer: the mix key through the seam (a side, 0..100), and the three needs when the board exists. */
	| { action: 'lateJoin'; mainId: string; side?: number; ranked?: string[] };

export interface ClassNeedsStageRequest {
	mainId: string;
}

/** Live class numbers for the teacher screen. Counts only: never a name, a uid or a side. */
export interface ClassNeedsStageResponse {
	seq: number;
	joined: number;
	ready: number;
	sideChosen: number;
	needsSent: number;
	picked: number;
	groupsSent: number;
	comparisonsDone: number;
	/** Class totals per side, shown only above the existing minimum (classSupportShown). */
	sideTotals?: { a: number; b: number; center: number };
	/** The best final proposal's coverage so far, 0..1. */
	bestCover?: number;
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

export interface ClassNeedsCheckResponse {
	ok: boolean;
	reason?: NeedsRefusal;
	coverage?: Coverage;
	/** Needs answered, out of the needs of this version. */
	answered?: number;
	total?: number;
	hash?: string;
}

export interface ClassNeedsEditNeedResponse extends ClassNeedsOk {
	need: ClassNeed;
}
