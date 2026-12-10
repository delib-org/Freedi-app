import type {
	ActivityRunState,
	ProcessTool,
	StageState,
	StudioKeyNumber,
	StudioKeyNumberView,
	StudioProcessActivityRef,
	StudioProcessLinkRef,
	StudioProcessStage,
	StudioStagePatch,
} from '@freedi/shared-types';
import { stageTools } from '@freedi/shared-types';
import type { StageActivityView } from '@/db/processActivities';
import { sumKeyNumbers, typedKeyNumbers } from '@/process/processView';

/**
 * Pure rules of the Stage screen: which action leads, how the activity list is
 * narrowed, which sentence a refusal gets and what the key numbers row holds.
 * No I/O and no React, so every state of IA §7 can be tested without a screen.
 */

/** Above this many activities the state filter and the search by label appear. */
export const FILTER_THRESHOLD = 8;

// ─── The leading action ────────────────────────────────────────────────────

export type StagePrimaryAction =
	| 'addActivity'
	| 'linkActivity'
	| 'addOutside'
	| 'openStage'
	| 'closeStage'
	| 'writeLearned'
	| 'none';

export interface PrimaryActionInput {
	state: StageState;
	/** Every tool the stage uses. */
	tools: readonly ProcessTool[];
	activityCount: number;
	outsideCount: number;
	hasLearned: boolean;
	processAlreadyHappened: boolean;
}

/**
 * UX decision 5. Planned with nothing in it: add it (link it when the tool is
 * Tables or Class, which are not created from Studio, or when the process
 * already happened). Planned with something, or outside the apps: open the
 * stage. Open: close it. Closed: write what we learned, if it is empty.
 * Skipped: none.
 */
export function primaryAction(input: PrimaryActionInput): StagePrimaryAction {
	const { state, tools, activityCount, outsideCount, hasLearned, processAlreadyHappened } = input;
	if (state === 'skipped') return 'none';
	if (state === 'closed') return hasLearned ? 'none' : 'writeLearned';
	if (state === 'open') return 'closeStage';

	const apps = tools.filter((tool) => tool !== 'outside');
	if (apps.length === 0) return outsideCount === 0 ? 'addOutside' : 'openStage';
	if (activityCount > 0 || outsideCount > 0) return 'openStage';

	// Tables and Class are linked, not created: with only those the lead is "link".
	return processAlreadyHappened || !apps.some((tool) => CREATABLE_TOOLS.includes(tool))
		? 'linkActivity'
		: 'addActivity';
}

/** Tools Studio can create an activity for (Tables and Class are linked only, IA A9). */
export const CREATABLE_TOOLS: readonly ProcessTool[] = ['sign', 'massConsensus', 'join', 'main'];

/** The tools of a stage Studio can create an activity for, in the stage's order. */
export function creatableTools(tools: readonly ProcessTool[]): ProcessTool[] {
	return tools.filter((tool) => CREATABLE_TOOLS.includes(tool));
}

/** Risk 6: a process whose top is a linked item cannot hold a new child. */
export function canCreateInStage(tools: readonly ProcessTool[], topIsLinkedItem: boolean): boolean {
	return !topIsLinkedItem && creatableTools(tools).length > 0;
}

// ─── Activities: filter and search ─────────────────────────────────────────

export type ActivityFilter = 'all' | ActivityRunState;

export function showsFilter(count: number): boolean {
	return count > FILTER_THRESHOLD;
}

/** Counts per filter pill; "all" is the whole list. */
export function filterCounts(items: readonly StageActivityView[]): Record<ActivityFilter, number> {
	const counts: Record<ActivityFilter, number> = {
		all: items.length,
		queued: 0,
		open: 0,
		frozen: 0,
		closed: 0,
	};
	for (const item of items) {
		if (item.runState) counts[item.runState] += 1;
	}

	return counts;
}

/** Narrows by run state and by a search word over label and title; keeps the order. */
export function narrowActivities(
	items: readonly StageActivityView[],
	filter: ActivityFilter,
	search: string,
): StageActivityView[] {
	const needle = search.trim().toLowerCase();

	return items.filter((item) => {
		if (filter !== 'all' && item.runState !== filter) return false;
		if (!needle) return true;

		return `${item.label ?? ''} ${item.title}`.toLowerCase().includes(needle);
	});
}

/** IA §8: by label (numbers in natural order), then by their order in the stage. */
export function sortByLabel(items: readonly StageActivityView[]): StageActivityView[] {
	return items
		.map((item, index) => ({ item, index }))
		.sort((a, b) => {
			const left = a.item.label?.trim() ?? '';
			const right = b.item.label?.trim() ?? '';
			if (left && right) return left.localeCompare(right, undefined, { numeric: true });
			if (left) return -1;
			if (right) return 1;

			return a.index - b.index;
		})
		.map(({ item }) => item);
}

// ─── Refusal sentences ─────────────────────────────────────────────────────

/** i18n key of the plain sentence for a `resolveRef` / link refusal reason. */
export function refusalKey(reason: string | undefined): string {
	switch (reason) {
		case 'not-found':
			return 'We could not find that activity. Check the link and try again.';
		case 'not-in-organization':
			return 'That activity belongs to another organization.';
		case 'unsupported':
			return 'Studio cannot link that kind of activity yet.';
		case 'not-teacher':
			return 'Only the lesson’s own teacher can link it.';
		case 'not-host':
			return 'Only the host of that registration can link it.';
		case 'no-questions':
			return 'That survey has no title or questions yet.';
		default:
			return 'That activity cannot be linked.';
	}
}

// ─── Key numbers ───────────────────────────────────────────────────────────

/** The numbers a stage shows: its activities' live totals first, then its typed ones. */
export function stageKeyNumbers(
	items: readonly StageActivityView[],
	typed: readonly StudioKeyNumber[],
): StudioKeyNumberView[] {
	return sumKeyNumbers([...items.flatMap((item) => item.numbers), ...typedKeyNumbers(typed)]);
}

/**
 * An address a person typed, as an http(s) URL; null when it is not one. A bare
 * "example.org/x" gets https://. Anything else (javascript:, mailto:, spaces) is refused.
 */
export function normalizeWebUrl(input: string): string | null {
	const text = input.trim();
	if (!text || /\s/.test(text)) return null;
	const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
	try {
		const url = new URL(candidate);

		return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
	} catch {
		return null;
	}
}

/** A fresh id for a typed number or an outside link (unique inside a stage). */
export function newItemId(prefix: string): string {
	return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** The typed numbers with one value replaced. */
export function withTypedValue(
	numbers: readonly StudioKeyNumber[],
	id: string,
	value: number,
): StudioKeyNumber[] {
	return numbers.map((number) => (number.id === id ? { ...number, value } : number));
}

// ─── References ────────────────────────────────────────────────────────────

/** The tool a stored reference was linked with, to send again when it is linked again (Undo). */
function toolHint(ref: StudioProcessActivityRef): { tool?: ProcessTool } {
	return ref.tool ? { tool: ref.tool } : {};
}

/** The `{kind, id, label}` the link callable takes for a reference a stage already holds. */
export function linkInputOf(
	ref: StudioProcessActivityRef,
	label: string | undefined = ref.label,
): StudioProcessLinkRef {
	switch (ref.kind) {
		case 'survey':
			return { kind: 'survey', id: ref.surveyId, label, ...toolHint(ref) };
		case 'tableAssignment':
			return { kind: 'tableAssignment', id: ref.tableAssignmentId, label, ...toolHint(ref) };
		default:
			return { kind: 'statement', id: ref.statementId, label, ...toolHint(ref) };
	}
}

/**
 * All the labels of a stage in one call: only the rows whose label changed,
 * each named by its own reference. A reference already in the stage is only
 * relabelled by the server, so one call saves twelve tables.
 */
export function labelUpdates(
	refs: readonly StudioProcessActivityRef[],
	draft: Readonly<Record<string, string>>,
): StudioProcessLinkRef[] {
	return refs
		.filter((ref) => ref.activityId in draft && draft[ref.activityId].trim() !== (ref.label ?? ''))
		.map((ref) => linkInputOf(ref, draft[ref.activityId].trim()));
}

// ─── Dates ─────────────────────────────────────────────────────────────────

/** "12.3 – 14.3.2026"; one date when only one is set; empty when neither. Western digits. */
export function formatStageDates(
	startsAt: number | undefined,
	endsAt: number | undefined,
	locale: string,
): string {
	const format = (stamp: number) => {
		try {
			return new Intl.DateTimeFormat(`${locale}-u-nu-latn`, {
				day: 'numeric',
				month: 'numeric',
				year: 'numeric',
			}).format(new Date(stamp));
		} catch {
			return new Date(stamp).toLocaleDateString();
		}
	};
	if (startsAt !== undefined && endsAt !== undefined) {
		return `${format(startsAt)} – ${format(endsAt)}`;
	}
	if (startsAt !== undefined) return format(startsAt);
	if (endsAt !== undefined) return format(endsAt);

	return '';
}

// ─── Sources and removal ───────────────────────────────────────────────────

/** The stages that still name `stageId` as a source. */
export function dependantsOf(
	stages: readonly StudioProcessStage[],
	stageId: string,
): StudioProcessStage[] {
	return stages.filter((stage) => stage.sourceStageIds.includes(stageId));
}

/** True when removing the stage loses something the manager wrote or linked. */
export function stageHoldsSomething(stage: StudioProcessStage, dependants: number): boolean {
	return (
		stage.activities.length > 0 ||
		stage.outsideLinks.length > 0 ||
		stage.keyNumbers.length > 0 ||
		Boolean(stage.learned?.trim()) ||
		Boolean(stage.processingNote?.trim()) ||
		dependants > 0
	);
}

/** Everything a stage holds as a save patch, to put a removed stage back (Undo). */
export function patchOfStage(stage: StudioProcessStage): StudioStagePatch {
	return {
		name: stage.name,
		tools: stageTools(stage),
		state: stage.state,
		sourceStageIds: stage.sourceStageIds,
		keyNumbers: stage.keyNumbers,
		outsideLinks: stage.outsideLinks,
		...(stage.purpose && { purpose: stage.purpose }),
		...(stage.audience && { audience: stage.audience }),
		...(stage.startsAt !== undefined && { startsAt: stage.startsAt }),
		...(stage.endsAt !== undefined && { endsAt: stage.endsAt }),
		...(stage.processingNote && { processingNote: stage.processingNote }),
		...(stage.learned && { learned: stage.learned }),
		...(stage.skipReason && { skipReason: stage.skipReason }),
	};
}

/** The stage order after moving one stage a step; the same order when it cannot move. */
export function movedOrder(
	stages: readonly StudioProcessStage[],
	stageId: string,
	step: -1 | 1,
): string[] {
	const ids = stages.map((stage) => stage.stageId);
	const index = ids.indexOf(stageId);
	const target = index + step;
	if (index < 0 || target < 0 || target >= ids.length) return ids;
	[ids[index], ids[target]] = [ids[target], ids[index]];

	return ids;
}

/** The neighbours of a stage, for the ‹ › links. */
export function neighbours(
	stages: readonly StudioProcessStage[],
	stageId: string,
): { previous?: StudioProcessStage; next?: StudioProcessStage } {
	const index = stages.findIndex((stage) => stage.stageId === stageId);
	if (index < 0) return {};

	return { previous: stages[index - 1], next: stages[index + 1] };
}
