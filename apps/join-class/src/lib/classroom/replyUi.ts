import m from 'mithril';
import type { Statement } from '@freedi/shared-types';

/**
 * Module state of the replies on a proposal (IA 22), Join's store pattern:
 * plain state + m.redraw. One replies sheet at a time, drawn by the reply host
 * over whatever step is showing (replies never close, so any step may open
 * them). Screens that own an edit box for the student's proposal register an
 * "improve" handler; the author's sheet offers "Improve my proposal" only when
 * one exists and the ballot is not frozen.
 */

export interface ReplyTarget {
	proposal: Statement;
	/** Back from the replies to the sheet they replaced ("כל ההצעות"): no sheet on a sheet. */
	onBack?: () => void;
}

export interface ReplyUiState {
	open: ReplyTarget | null;
	/** Every reply to the student's own proposal (the author listener). */
	toMe: Statement[];
	/** The read mark the unread count is measured from (ms). */
	readAt: number | undefined;
	/** Opens the screen's edit box, on the proposal whose replies were open. */
	improve: ((proposalId?: string) => void) | null;
	/** Own proposals the teacher hid: their replies leave the unread count (IA 24.2). */
	hiddenProposals: ReadonlySet<string>;
	/** Opens the replies of a proposal by id; set by the reply host once it is running. */
	openById: ((proposalId: string) => void) | null;
	/** The comment pinned above the edit box while the owner rewrites (see improveFromReplies). */
	pinned: PinnedReply | null;
}

export interface PinnedReply {
	proposalId: string;
	reply: Statement;
}

let improveOwner: object | null = null;

export const replyUi: ReplyUiState = {
	open: null,
	toMe: [],
	readAt: undefined,
	improve: null,
	hiddenProposals: new Set<string>(),
	openById: null,
	pinned: null,
};

export function openReplies(target: ReplyTarget): void {
	replyUi.open = target;
	m.redraw();
}

export function closeReplies(): void {
	replyUi.open = null;
	m.redraw();
}

/** Back from the replies: to the sheet they came from, else just closed. */
export function backFromReplies(): void {
	const back = replyUi.open?.onBack;
	replyUi.open = null;
	back?.();
	m.redraw();
}

/**
 * A screen with an edit box for the own proposal says how to open it. Called
 * on every draw (the handler closes over the screen's state); `owner` lets the
 * screen clear only its own handler when it goes away.
 */
export function setImproveHandler(owner: object, handler: (proposalId?: string) => void): void {
	improveOwner = owner;
	replyUi.improve = handler;
}

export function clearImproveHandler(owner: object): void {
	if (improveOwner !== owner) return;
	improveOwner = null;
	replyUi.improve = null;
}

/** "Improve my proposal using this comment": the sheet closes, the edit box opens with the comment pinned above it. */
export function improveFromReplies(reply?: Statement): void {
	const improve = replyUi.improve;
	const proposalId = replyUi.open?.proposal.statementId;
	replyUi.pinned = reply && proposalId ? { proposalId, reply } : null;
	replyUi.open = null;
	improve?.(proposalId);
	m.redraw();
}

/** The edit box closed or the new version was saved: the comment is no longer pinned. */
export function clearPinnedReply(): void {
	replyUi.pinned = null;
}

export function resetReplyUi(): void {
	replyUi.pinned = null;
	replyUi.open = null;
	replyUi.toMe = [];
	replyUi.readAt = undefined;
	replyUi.improve = null;
	replyUi.hiddenProposals = new Set<string>();
	replyUi.openById = null;
}
