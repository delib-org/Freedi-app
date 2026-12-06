import {
	InferOutput,
	array,
	boolean,
	integer,
	literal,
	maxLength,
	minLength,
	minValue,
	number,
	object,
	optional,
	picklist,
	pipe,
	regex,
	string,
	variant,
} from 'valibot';

/**
 * WizCol Studio — Process (תהליך).
 *
 * A process is one thin document over an organization's top Statement: a name,
 * a goal, a status and an ordered list of stages. A stage holds *references* to
 * activities that live in the apps (a statement, an MC survey, a Tables
 * registration) — never the activities themselves. Nothing passes between
 * stages by itself: a stage names earlier stages as sources and carries one
 * processing note.
 *
 * Stored at `studioProcesses/{organizationId}--{processId}`
 * (see getStudioProcessDocId). Written exclusively by the Studio process
 * Cloud Functions; clients only read, always with an `organizationId ==` filter.
 *
 * Spec: docs/ia/studio-process.md, plan: plans/studio-process-plan.md §1.
 */

// ─── Limits ────────────────────────────────────────────────────────────────

export const STUDIO_PROCESS_MAX_STAGES = 30;
export const STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE = 40;
export const STUDIO_PROCESS_MAX_ACTIVITIES_PER_PROCESS = 300;
export const STUDIO_PROCESS_MAX_SOURCES_PER_STAGE = 10;
export const STUDIO_PROCESS_MAX_KEY_NUMBERS_PER_STAGE = 8;
export const STUDIO_PROCESS_MAX_OUTSIDE_LINKS_PER_STAGE = 20;
/** Refs accepted by one resolve / link call (same ceiling as one stage). */
export const STUDIO_PROCESS_MAX_REFS_PER_CALL = STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE;
/** Process name, stage name, activity label, key-number caption, outside-link label. */
export const STUDIO_PROCESS_MAX_NAME_CHARS = 140;
export const STUDIO_PROCESS_MAX_GOAL_CHARS = 500;
export const STUDIO_PROCESS_MAX_AUDIENCE_CHARS = 200;
export const STUDIO_PROCESS_MAX_PROCESSING_NOTE_CHARS = 2000;
export const STUDIO_PROCESS_MAX_SKIP_REASON_CHARS = 300;
export const STUDIO_PROCESS_MAX_CLOSING_NOTE_CHARS = 300;
export const STUDIO_PROCESS_MAX_LEARNED_CHARS = 3000;
/** Bytes per kB for the document-size ceiling. */
const BYTES_PER_KB = 1000;
/** The server refuses to store a serialized process document above this size. */
export const STUDIO_PROCESS_MAX_DOC_BYTES = 700 * BYTES_PER_KB;
/** Client-minted stage ids (optimistic UI, idempotent retry). */
export const STUDIO_STAGE_ID_PATTERN = /^[A-Za-z0-9_-]{6,40}$/;
/** Prefix of a stage derived from an existing activity (see legacyStageId). */
export const STUDIO_LEGACY_STAGE_ID_PREFIX = 's_';

// ─── Enumerations ──────────────────────────────────────────────────────────

/** The app a stage runs on. `outside` = nothing in the apps (a meeting, a ballot box). */
export const ProcessToolSchema = picklist([
	'sign',
	'massConsensus',
	'join',
	'class',
	'tables',
	'main',
	'outside',
]);
export type ProcessTool = InferOutput<typeof ProcessToolSchema>;

/** A stage may use several tools (Tal 2026-12-06): at most one of each. */
export const STUDIO_PROCESS_MAX_TOOLS_PER_STAGE = ProcessToolSchema.options.length;

/** Exactly one purpose per stage. */
export const StagePurposeSchema = picklist([
	'collect',
	'register',
	'draft',
	'comment',
	'converge',
	'decide',
]);
export type StagePurpose = InferOutput<typeof StagePurposeSchema>;

/** The manager's word on where a stage stands (not the activities' run state). */
export const StageStateSchema = picklist(['planned', 'open', 'closed', 'skipped']);
export type StageState = InferOutput<typeof StageStateSchema>;

/** A process is never "closed": it ends only by the manager's decision. */
export const ProcessStatusSchema = picklist([
	'planning',
	'running',
	'goalReached',
	'goalNotReached',
]);
export type ProcessStatus = InferOutput<typeof ProcessStatusSchema>;

/** What a stage can hold by reference. */
export const StudioProcessRefKindSchema = picklist(['statement', 'survey', 'tableAssignment']);
export type StudioProcessRefKind = InferOutput<typeof StudioProcessRefKindSchema>;

// ─── Building blocks ───────────────────────────────────────────────────────

const NameSchema = pipe(string(), maxLength(STUDIO_PROCESS_MAX_NAME_CHARS));
const StageIdSchema = pipe(string(), regex(STUDIO_STAGE_ID_PATTERN));
const TimestampSchema = pipe(number(), integer(), minValue(0));

const activityRefCommon = {
	/** The id used in URLs (?activity=, run/:aId, results/:aId). Unique inside a process. */
	activityId: string(),
	/** Short manager-given tag, e.g. "שולחן 3 · חינוך". */
	label: optional(NameSchema),
	/** Title at link time, so the stage renders before the activity loads. */
	title: string(),
	addedBy: string(),
	addedAt: TimestampSchema,
	/**
	 * The tool the manager's link named (its host decides: join.wizcol.com is Join even for
	 * an older session that carries no Join marker). Absent on legacy refs: display falls
	 * back to `toolOfStatement`. Always one the server accepted (see acceptToolHint).
	 */
	tool: optional(ProcessToolSchema),
};

/** An MC / Join / main-app question, a Sign document or a Class lesson. */
export const StudioProcessStatementRefSchema = object({
	...activityRefCommon,
	kind: literal('statement'),
	statementId: string(),
});
export type StudioProcessStatementRef = InferOutput<typeof StudioProcessStatementRefSchema>;

/** An MC survey. `statementId` is the head question; activityId equals it. */
export const StudioProcessSurveyRefSchema = object({
	...activityRefCommon,
	kind: literal('survey'),
	surveyId: string(),
	statementId: string(),
	questionIds: array(string()),
});
export type StudioProcessSurveyRef = InferOutput<typeof StudioProcessSurveyRefSchema>;

/** A Tables registration (`tableAssignments/{id}`). */
export const StudioProcessTableRefSchema = object({
	...activityRefCommon,
	kind: literal('tableAssignment'),
	tableAssignmentId: string(),
});
export type StudioProcessTableRef = InferOutput<typeof StudioProcessTableRefSchema>;

export const StudioProcessActivityRefSchema = variant('kind', [
	StudioProcessStatementRefSchema,
	StudioProcessSurveyRefSchema,
	StudioProcessTableRefSchema,
]);
export type StudioProcessActivityRef = InferOutput<typeof StudioProcessActivityRefSchema>;

/** A number typed by the manager. Live numbers are computed at read and never stored. */
export const StudioKeyNumberSchema = object({
	id: string(),
	caption: NameSchema,
	value: number(),
});
export type StudioKeyNumber = InferOutput<typeof StudioKeyNumberSchema>;

export const KeyNumberSourceSchema = picklist(['typed', 'live']);
export type KeyNumberSource = InferOutput<typeof KeyNumberSourceSchema>;

/**
 * A key number as shown on screen (view model, never stored): `typed` ones come
 * from `stage.keyNumbers`, `live` ones are read from the app at view time.
 */
export interface StudioKeyNumberView {
	value: number;
	caption: string;
	source: KeyNumberSource;
	/** The tool a live number is read from (IA §11). */
	tool?: ProcessTool;
}

/** Material for a stage outside the apps: a link, or a file in Storage. */
export const StudioOutsideLinkSchema = object({
	id: string(),
	kind: picklist(['link', 'file']),
	label: NameSchema,
	url: string(),
	/** Set for `file`: studioProcesses/{organizationId}/{processId}/{fileName}. */
	storagePath: optional(string()),
	addedBy: string(),
	addedAt: TimestampSchema,
});
export type StudioOutsideLink = InferOutput<typeof StudioOutsideLinkSchema>;

// ─── Stage and process ─────────────────────────────────────────────────────

/** Code name `StudioProcessStage`: `Stage` is taken by the main app's multi-stage model. */
export const StudioProcessStageSchema = object({
	stageId: StageIdSchema,
	name: NameSchema,
	/** Optional in the schema: legacy (derived) stages have none. */
	purpose: optional(StagePurposeSchema),
	audience: optional(pipe(string(), maxLength(STUDIO_PROCESS_MAX_AUDIENCE_CHARS))),
	/**
	 * Legacy single tool. Stored docs written before 2026-12-06 carry only this. New
	 * writes keep `tool = tools[0]` for older readers. Read through `stageTools`.
	 */
	tool: optional(ProcessToolSchema),
	/** The tools the stage uses (1..7, unique). Read through `stageTools`. */
	tools: optional(
		pipe(
			array(ProcessToolSchema),
			minLength(1),
			maxLength(STUDIO_PROCESS_MAX_TOOLS_PER_STAGE),
		),
	),
	startsAt: optional(TimestampSchema),
	endsAt: optional(TimestampSchema),
	state: StageStateSchema,
	/** Earlier, non-skipped stages of the same process this stage is based on. */
	sourceStageIds: pipe(array(StageIdSchema), maxLength(STUDIO_PROCESS_MAX_SOURCES_PER_STAGE)),
	processingNote: optional(
		pipe(string(), maxLength(STUDIO_PROCESS_MAX_PROCESSING_NOTE_CHARS)),
	),
	learned: optional(pipe(string(), maxLength(STUDIO_PROCESS_MAX_LEARNED_CHARS))),
	skipReason: optional(pipe(string(), maxLength(STUDIO_PROCESS_MAX_SKIP_REASON_CHARS))),
	keyNumbers: pipe(
		array(StudioKeyNumberSchema),
		maxLength(STUDIO_PROCESS_MAX_KEY_NUMBERS_PER_STAGE),
	),
	activities: pipe(
		array(StudioProcessActivityRefSchema),
		maxLength(STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE),
	),
	outsideLinks: pipe(
		array(StudioOutsideLinkSchema),
		maxLength(STUDIO_PROCESS_MAX_OUTSIDE_LINKS_PER_STAGE),
	),
});
export type StudioProcessStage = InferOutput<typeof StudioProcessStageSchema>;

export const StudioProcessSchema = object({
	/** `{organizationId}--{processId}` */
	processDocId: string(),
	organizationId: string(),
	/** The top Statement id; also the URL param. */
	processId: string(),
	name: pipe(string(), minLength(1), maxLength(STUDIO_PROCESS_MAX_NAME_CHARS)),
	/** Required by the create callable; optional here because legacy processes have none. */
	goal: optional(pipe(string(), maxLength(STUDIO_PROCESS_MAX_GOAL_CHARS))),
	status: ProcessStatusSchema,
	closingNote: optional(pipe(string(), maxLength(STUDIO_PROCESS_MAX_CLOSING_NOTE_CHARS))),
	endedAt: optional(TimestampSchema),
	/** While true, new stages default to `closed` (entering a process that already happened). */
	alreadyHappened: optional(boolean()),
	stages: pipe(array(StudioProcessStageSchema), maxLength(STUDIO_PROCESS_MAX_STAGES)),
	/** Flat list of every stage reference's activityId, kept by the server. */
	activityIds: pipe(array(string()), maxLength(STUDIO_PROCESS_MAX_ACTIVITIES_PER_PROCESS)),
	/** Children of the top the manager removed from a stage: never re-derived as a stage. */
	detachedActivityIds: optional(array(string())),
	archived: optional(boolean()),
	createdBy: string(),
	createdAt: TimestampSchema,
	lastUpdate: TimestampSchema,
	version: pipe(number(), integer(), minValue(0)),
});
export type StudioProcess = InferOutput<typeof StudioProcessSchema>;

// ─── Ids ───────────────────────────────────────────────────────────────────

/** Build the deterministic doc id of a process. */
export function getStudioProcessDocId(organizationId: string, processId: string): string {
	return `${organizationId}--${processId}`;
}

/** Radix of the short stable hash used when an activity id cannot be a stage id as is. */
const HASH_RADIX = 36;
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** Short stable hash (FNV-1a, base 36) of a string. */
function shortHash(input: string): string {
	let hash = FNV_OFFSET_BASIS;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, FNV_PRIME) >>> 0;
	}

	return hash.toString(HASH_RADIX);
}

/**
 * Id of the stage derived from an existing activity, so its URL survives
 * materialization. `s_{activityId}` when that is a valid stage id, otherwise
 * `s_` plus a short stable hash. The single entry point for client, server and
 * the legacy redirect.
 */
export function legacyStageId(activityId: string): string {
	const plain = `${STUDIO_LEGACY_STAGE_ID_PREFIX}${activityId}`;

	return STUDIO_STAGE_ID_PATTERN.test(plain)
		? plain
		: `${STUDIO_LEGACY_STAGE_ID_PREFIX}${shortHash(activityId)}`;
}
