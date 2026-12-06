import { type ActivityRunState, statementRunState } from '../event/activityRunState';
import { isActivityStatement } from '../event/activityRegistry';
import { toolOfStatement } from '../event/processToolRegistry';
import type { OrganizationActivity } from '../organization/Organization';
import type { Statement } from '../statement/StatementTypes';
import {
	getStudioProcessDocId,
	legacyStageId,
	STUDIO_PROCESS_MAX_NAME_CHARS,
	type ProcessTool,
	type StageState,
	type StudioProcess,
	type StudioProcessActivityRef,
	type StudioProcessStage,
} from './StudioProcess';

/**
 * Studio Process — pure helpers shared by the client (display) and the server
 * (materialization on first write). No I/O, no clock: everything that varies
 * comes in as an argument.
 */

export interface ReconcileInput {
	/** The top Statement the process sits over (owned, or the linked item itself). */
	top: Statement;
	/** Direct children of the top. Ignored when `link` is set (the item is the activity). */
	children: Statement[];
	/** The organization's link record when the top is a linked board item, else null. */
	link: OrganizationActivity | null;
}

/** An activity found under the top that a stage may or may not reference yet. */
interface DerivedActivity {
	activityId: string;
	name: string;
	tool: ProcessTool;
	state: StageState;
	ref: StudioProcessActivityRef;
}

/** Name used when a derived title is empty. */
export const STUDIO_PROCESS_DEFAULT_NAME = 'Untitled';

/** A derived name or title: trimmed, capped, never empty. */
function boundedName(text: string | undefined): string {
	const trimmed = (text ?? '').trim().slice(0, STUDIO_PROCESS_MAX_NAME_CHARS).trim();

	return trimmed || STUDIO_PROCESS_DEFAULT_NAME;
}

/** Stage state from an activity's run state (`queued` → planned, `open`/`frozen` → open). */
export function stageStateFromRunState(runState: ActivityRunState): StageState {
	switch (runState) {
		case 'closed':
			return 'closed';
		case 'open':
		case 'frozen':
			return 'open';
		case 'queued':
		default:
			return 'planned';
	}
}

function derivedFromStatement(statement: Statement): DerivedActivity {
	const activityId = statement.statementId;

	return {
		activityId,
		name: boundedName(statement.statement),
		tool: toolOfStatement(statement),
		state: stageStateFromRunState(statementRunState(statement)),
		ref: {
			kind: 'statement',
			activityId,
			statementId: activityId,
			title: boundedName(statement.statement),
			addedBy: statement.creatorId,
			addedAt: statement.createdAt,
		},
	};
}

/** The board title of a linked item: the org's label, else the survey's, else the question's. */
function linkTitle(link: OrganizationActivity): string {
	return boundedName(link.label || link.surveyTitle || link.statementTitle);
}

function derivedFromLink(top: Statement, link: OrganizationActivity): DerivedActivity {
	const activityId = link.statementId;
	const title = linkTitle(link);
	const common = { activityId, title, addedBy: link.addedBy, addedAt: link.addedAt };

	if (link.surveyId) {
		return {
			activityId,
			name: title,
			tool: 'massConsensus',
			state: stageStateFromRunState(statementRunState(top)),
			ref: {
				...common,
				kind: 'survey',
				surveyId: link.surveyId,
				statementId: activityId,
				questionIds: link.surveyQuestionIds ?? [activityId],
			},
		};
	}

	return {
		activityId,
		name: title,
		tool: toolOfStatement(top),
		state: stageStateFromRunState(statementRunState(top)),
		ref: { ...common, kind: 'statement', statementId: activityId },
	};
}

function isProcessActivity(statement: Statement): boolean {
	return isActivityStatement(statement) || statement.isDocument === true;
}

function byOrder(a: Statement, b: Statement): number {
	return (a.order ?? 0) - (b.order ?? 0) || a.createdAt - b.createdAt;
}

function derivedActivitiesOf({ top, children, link }: ReconcileInput): DerivedActivity[] {
	if (link) return [derivedFromLink(top, link)];

	const seen = new Set<string>();
	const unique = children.filter((child) => {
		if (seen.has(child.statementId)) return false;
		seen.add(child.statementId);

		return true;
	});

	return unique.filter(isProcessActivity).sort(byOrder).map(derivedFromStatement);
}

/**
 * A deterministic stage id for a derived activity that is not taken yet. If
 * `s_X` belongs to a stored stage that no longer references X, X gets the
 * next variant instead of being dropped.
 */
function freeStageId(activityId: string, taken: Set<string>): string {
	let attempt = 0;
	let stageId = legacyStageId(activityId);
	while (taken.has(stageId)) {
		attempt += 1;
		stageId = legacyStageId(`${activityId}:${attempt}`);
	}

	return stageId;
}

function stageFromDerived(derived: DerivedActivity, stageId: string): StudioProcessStage {
	return {
		stageId,
		name: derived.name,
		tool: derived.tool,
		tools: [derived.tool],
		state: derived.state,
		sourceStageIds: [],
		keyNumbers: [],
		activities: [derived.ref],
		outsideLinks: [],
	};
}

/** Activity ids referenced by any stage of the process. */
function placedActivityIds(stages: StudioProcessStage[]): Set<string> {
	const placed = new Set<string>();
	for (const stage of stages) {
		for (const ref of stage.activities) placed.add(ref.activityId);
	}

	return placed;
}

/** Flat list of every referenced activity id, in stage order (the server-kept `activityIds`). */
export function flattenActivityIds(stages: StudioProcessStage[]): string[] {
	return stages.flatMap((stage) => stage.activities.map((ref) => ref.activityId));
}

/** Legacy status: running as soon as any stage is open or closed; never derived as ended. */
function legacyStatus(stages: StudioProcessStage[]): StudioProcess['status'] {
	return stages.some((stage) => stage.state === 'open' || stage.state === 'closed')
		? 'running'
		: 'planning';
}

/**
 * "The process you see": the stored stages plus one derived stage per activity
 * of the top that no stage references and that is not in `detachedActivityIds`.
 *
 * With `stored = null` this is the legacy case (an existing top question or a
 * linked board item with no process document yet): name = board title, no goal,
 * one stage per child in `order` (a linked item gives one stage for itself),
 * status `running` if any stage is open or closed, else `planning`.
 *
 * The client derives this for display; the server runs the same function inside
 * every write transaction to materialize it. A derived stage id is
 * `s_{activityId}` (legacyStageId), so its URL survives materialization.
 */
export function reconcileProcess(
	stored: StudioProcess | null,
	input: ReconcileInput,
): StudioProcess {
	const { top, link } = input;
	const organizationId = stored?.organizationId ?? link?.organizationId ?? top.organizationId ?? '';
	const storedStages = stored?.stages ?? [];
	const placed = placedActivityIds(storedStages);
	const detached = new Set(stored?.detachedActivityIds ?? []);
	const takenStageIds = new Set(storedStages.map((stage) => stage.stageId));

	const trailing = derivedActivitiesOf(input)
		.filter((derived) => !placed.has(derived.activityId) && !detached.has(derived.activityId))
		.map((derived) => {
			const stageId = freeStageId(derived.activityId, takenStageIds);
			takenStageIds.add(stageId);

			return stageFromDerived(derived, stageId);
		});
	const stages = [...storedStages, ...trailing];

	if (stored) {
		return { ...stored, stages, activityIds: flattenActivityIds(stages) };
	}

	return {
		processDocId: getStudioProcessDocId(organizationId, top.statementId),
		organizationId,
		processId: top.statementId,
		name: link ? linkTitle(link) : boundedName(top.statement),
		status: legacyStatus(stages),
		stages,
		activityIds: flattenActivityIds(stages),
		createdBy: link?.addedBy ?? top.creatorId,
		createdAt: link?.addedAt ?? top.createdAt,
		lastUpdate: link?.lastUpdate ?? top.lastUpdate,
		version: 0,
	};
}

/**
 * Sources of a stage that are no longer valid: missing, skipped, or not earlier
 * in the order (later, or the stage itself). Nothing is deleted; the stage shows
 * "a source of this stage is no longer valid".
 */
export function invalidSourceIds(process: StudioProcess, stageId: string): string[] {
	const index = process.stages.findIndex((stage) => stage.stageId === stageId);
	if (index < 0) return [];

	return process.stages[index].sourceStageIds.filter((sourceId) => {
		const sourceIndex = process.stages.findIndex((stage) => stage.stageId === sourceId);

		return (
			sourceIndex < 0 || sourceIndex >= index || process.stages[sourceIndex].state === 'skipped'
		);
	});
}

/**
 * Activity ids that sit inside a stage of ANOTHER process. An item that is on
 * the board as its own one-stage process and is then linked into a stage of a
 * bigger process leaves the Processes list; a process never absorbs itself.
 */
export function absorbedActivityIds(processes: readonly StudioProcess[]): Set<string> {
	const absorbed = new Set<string>();
	for (const process of processes) {
		for (const stage of process.stages) {
			for (const ref of stage.activities) {
				if (ref.activityId !== process.processId) absorbed.add(ref.activityId);
			}
		}
	}

	return absorbed;
}

/** The tool a stored reference names by itself: its hint, else what its kind implies. */
export function toolOfRef(ref: StudioProcessActivityRef): ProcessTool | undefined {
	if (ref.tool) return ref.tool;
	if (ref.kind === 'survey') return 'massConsensus';
	if (ref.kind === 'tableAssignment') return 'tables';

	return undefined;
}

/**
 * The tools the stage's ACTIVITIES run on: a ref's own tool, else the stage's
 * first tool (a legacy ref has no hint, and a legacy stage had one tool). These
 * cannot be unticked while the activity is in the stage. One helper for client
 * and server.
 */
export function heldTools(
	stage: Pick<StudioProcessStage, 'tool' | 'tools' | 'activities'>,
): ProcessTool[] {
	const fallback = stage.tools?.[0] ?? stage.tool;
	const held = stage.activities.flatMap((ref) => {
		const tool = toolOfRef(ref) ?? fallback;

		return tool ? [tool] : [];
	});

	return Array.from(new Set(held));
}

/**
 * Every tool a stage uses, in a stable order: the stored `tools` (else the
 * legacy `tool`), then any tool an activity names that the list lacks.
 * `toolOfActivity` lets the client look a statement's tool up (a ref with no
 * hint is a statement whose tool only the statement knows); it defaults to
 * `toolOfRef`. One helper for client and server. Never empty.
 */
export function stageTools(
	stage: Pick<StudioProcessStage, 'tool' | 'tools' | 'activities'>,
	toolOfActivity: (ref: StudioProcessActivityRef) => ProcessTool | undefined = toolOfRef,
): ProcessTool[] {
	const tools: ProcessTool[] = [...(stage.tools ?? (stage.tool ? [stage.tool] : []))];
	for (const ref of stage.activities) {
		const tool = toolOfActivity(ref);
		if (tool && !tools.includes(tool)) tools.push(tool);
	}

	return tools.length > 0 ? tools : ['main'];
}

/** The stage with `tools` set (deduplicated) and the legacy `tool` kept as `tools[0]`. */
export function withTools(
	stage: StudioProcessStage,
	tools: readonly ProcessTool[],
): StudioProcessStage {
	const unique = Array.from(new Set(tools));
	stage.tools = unique;
	stage.tool = unique[0];

	return stage;
}
