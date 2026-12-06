import type {
	ProcessTool,
	StudioProcessResolvedRef,
	StudioProcessStage,
} from '@freedi/shared-types';
import { stageOfActivity } from './processView';
import { refusalKey } from './stageModel';

/**
 * The rules of "Link an existing activity" (IA §11 rule 1, UX §4.6), pure so
 * every refusal can be tested without a screen. Everything chosen is checked as
 * ONE set: the server adds all of it or none, and so does the client, so a set
 * with an odd one out is refused whole and the odd one is named.
 */

export type LinkProblem =
	/** The server refused this one (not found, not yours, no title, …). */
	| { kind: 'refused'; index: number; reasonKey: string }
	/** Its tool differs from the others (mixed set). */
	| { kind: 'mixed'; index: number }
	/** The stage already holds activities of another tool. */
	| { kind: 'wrongTool'; index: number }
	/** It sits in another stage of this process: offer to move it. */
	| { kind: 'inOtherStage'; index: number; stageId: string; stageName: string };

export interface LinkCheck {
	/** Every problem, in the order of the chosen items. */
	problems: LinkProblem[];
	/** The set can be sent: nothing refused, mixed or of the wrong tool (moves are the person's call). */
	ok: boolean;
	/** The stage is empty and the whole set is of one other tool: set the tool first. */
	toolToSet: ProcessTool | null;
	/** Indexes of items that need "Move to this stage" before the link can be sent. */
	needsMove: number[];
}

/**
 * `resolved` is the answer of `fn_studioProcessResolveRef` for the chosen set,
 * in the same order. Items not resolved yet are skipped (a lookup is running).
 */
export function checkLinkSet(
	stage: Pick<StudioProcessStage, 'stageId' | 'tool' | 'activities'>,
	stages: readonly StudioProcessStage[],
	resolved: readonly (StudioProcessResolvedRef | undefined)[],
): LinkCheck {
	const problems: LinkProblem[] = [];

	resolved.forEach((item, index) => {
		if (item && !item.allowed) {
			problems.push({ kind: 'refused', index, reasonKey: refusalKey(item.reason) });
		}
	});

	const allowed = resolved.flatMap((item, index) => (item?.allowed ? [{ item, index }] : []));
	const tools = Array.from(new Set(allowed.map(({ item }) => item.tool)));
	let toolToSet: ProcessTool | null = null;

	if (tools.length > 1) {
		// The odd one out is whichever differs from the first chosen.
		const first = tools[0];
		allowed
			.filter(({ item }) => item.tool !== first)
			.forEach(({ index }) => problems.push({ kind: 'mixed', index }));
	} else if (tools.length === 1 && tools[0] !== stage.tool) {
		if (stage.activities.length === 0) {
			// IA §8: with no tool chosen yet, a pasted link sets it.
			toolToSet = tools[0];
		} else {
			allowed.forEach(({ index }) => problems.push({ kind: 'wrongTool', index }));
		}
	}

	allowed.forEach(({ item, index }) => {
		const holder = stageOfActivity(stages, item.activityId);
		if (holder && holder.stageId !== stage.stageId) {
			problems.push({
				kind: 'inOtherStage',
				index,
				stageId: holder.stageId,
				stageName: holder.name,
			});
		}
	});

	const blocking = problems.filter((problem) => problem.kind !== 'inOtherStage');

	return {
		problems,
		ok: blocking.length === 0,
		toolToSet: blocking.length === 0 ? toolToSet : null,
		needsMove: problems.filter((p) => p.kind === 'inOtherStage').map((p) => p.index),
	};
}

/** What the link callable's error means for the person (its `details` name the odd one). */
export type LinkFailure =
	| { kind: 'move'; stageId: string; activityId: string }
	| { kind: 'refused'; id: string; reasonKey: string }
	| { kind: 'wrongTool'; id: string }
	| { kind: 'unknown' };

interface CallableErrorShape {
	code?: unknown;
	details?: unknown;
}

function detailsOf(error: unknown): Record<string, unknown> {
	const { details } = (error ?? {}) as CallableErrorShape;

	return details && typeof details === 'object' ? (details as Record<string, unknown>) : {};
}

/** Maps the callable's `already-exists`, `permission-denied`, `not-found` and `failed-precondition`. */
export function linkFailureOf(error: unknown): LinkFailure {
	const { code } = (error ?? {}) as CallableErrorShape;
	const details = detailsOf(error);
	const text = (value: unknown): string => (typeof value === 'string' ? value : '');

	if (typeof code === 'string' && code.endsWith('already-exists')) {
		return { kind: 'move', stageId: text(details.stageId), activityId: text(details.activityId) };
	}
	if (typeof code === 'string' && code.endsWith('failed-precondition')) {
		return details.reason === 'wrong-tool'
			? { kind: 'wrongTool', id: text(details.id) }
			: { kind: 'unknown' };
	}
	if (typeof code === 'string' && /(permission-denied|not-found)$/.test(code)) {
		return { kind: 'refused', id: text(details.id), reasonKey: refusalKey(text(details.reason)) };
	}

	return { kind: 'unknown' };
}
