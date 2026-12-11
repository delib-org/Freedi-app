import {
	InferOutput,
	array,
	boolean,
	integer,
	maxLength,
	minLength,
	minValue,
	nullish,
	number,
	object,
	picklist,
	pipe,
	string,
} from 'valibot';
import {
	ProcessStatusSchema,
	ProcessToolSchema,
	StagePurposeSchema,
	StageStateSchema,
	StudioOutsideLinkSchema,
	StudioKeyNumberSchema,
	StudioProcessRefKindSchema,
	STUDIO_PROCESS_MAX_AUDIENCE_CHARS,
	STUDIO_PROCESS_MAX_CLOSING_NOTE_CHARS,
	STUDIO_PROCESS_MAX_GOAL_CHARS,
	STUDIO_PROCESS_MAX_KEY_NUMBERS_PER_STAGE,
	STUDIO_PROCESS_MAX_LEARNED_CHARS,
	STUDIO_PROCESS_MAX_NAME_CHARS,
	STUDIO_PROCESS_MAX_OUTSIDE_LINKS_PER_STAGE,
	STUDIO_PROCESS_MAX_PROCESSING_NOTE_CHARS,
	STUDIO_PROCESS_MAX_REFS_PER_CALL,
	STUDIO_PROCESS_MAX_SKIP_REASON_CHARS,
	STUDIO_PROCESS_MAX_SOURCES_PER_STAGE,
	STUDIO_PROCESS_MAX_STAGES,
	STUDIO_PROCESS_MAX_TOOLS_PER_STAGE,
} from './StudioProcess';
import type { FullExportResponse } from '../../utils/exportFormat';

/**
 * Wire contracts of the Studio process callables (region me-west1). Clients and
 * `functions/src/organizations/process/` both import these; drift is a compile
 * error. Caller must be an organization `owner` or `admin`.
 *
 * Every optional request field is `nullish`: `null` is accepted as "absent"
 * (callable payloads cross JSON). Inside a stage patch an absent field means
 * "unchanged" and an explicit `null` means "clear".
 */

const NonEmptyNameSchema = pipe(
	string(),
	minLength(1),
	maxLength(STUDIO_PROCESS_MAX_NAME_CHARS),
);
const TimestampSchema = pipe(number(), integer(), minValue(0));

/** One reference sent to resolve / link: what it is and the id the user pasted or picked. */
export const StudioProcessRefInputSchema = object({
	kind: StudioProcessRefKindSchema,
	id: pipe(string(), minLength(1)),
	/** Which tool the pasted link's host named; accepted only when it fits the ref. */
	tool: nullish(ProcessToolSchema),
});
export type StudioProcessRefInput = InferOutput<typeof StudioProcessRefInputSchema>;

const RefsSchema = pipe(
	array(StudioProcessRefInputSchema),
	minLength(1),
	maxLength(STUDIO_PROCESS_MAX_REFS_PER_CALL),
);

// ─── fn_studioProcessCreate ────────────────────────────────────────────────

export const StudioProcessCreateRequestSchema = object({
	organizationId: string(),
	name: NonEmptyNameSchema,
	/** Required on create (legacy processes have none). */
	goal: pipe(string(), minLength(1), maxLength(STUDIO_PROCESS_MAX_GOAL_CHARS)),
	alreadyHappened: nullish(boolean()),
	/** Client-minted; a retry with the same id returns the existing process. */
	processId: nullish(string()),
});
export type StudioProcessCreateRequest = InferOutput<typeof StudioProcessCreateRequestSchema>;
export interface StudioProcessCreateResponse {
	processId: string;
}

// ─── fn_studioProcessUpdate ────────────────────────────────────────────────

export const StudioProcessPatchSchema = object({
	name: nullish(NonEmptyNameSchema),
	goal: nullish(pipe(string(), maxLength(STUDIO_PROCESS_MAX_GOAL_CHARS))),
	/** `goalReached` / `goalNotReached` end the process; `running` reopens it. */
	status: nullish(ProcessStatusSchema),
	closingNote: nullish(pipe(string(), maxLength(STUDIO_PROCESS_MAX_CLOSING_NOTE_CHARS))),
	alreadyHappened: nullish(boolean()),
	/** Must be a permutation of the current stage ids. */
	stageOrder: nullish(pipe(array(string()), maxLength(STUDIO_PROCESS_MAX_STAGES))),
	archived: nullish(boolean()),
});
export type StudioProcessPatch = InferOutput<typeof StudioProcessPatchSchema>;

export const StudioProcessUpdateRequestSchema = object({
	organizationId: string(),
	processId: string(),
	patch: StudioProcessPatchSchema,
});
export type StudioProcessUpdateRequest = InferOutput<typeof StudioProcessUpdateRequestSchema>;
export interface StudioProcessUpdateResponse {
	version: number;
}

// ─── fn_studioProcessStageSave ─────────────────────────────────────────────

/** Fields of a stage a save may set; the server owns `stageId` and `activities`. */
export const StudioStagePatchSchema = object({
	name: nullish(NonEmptyNameSchema),
	purpose: nullish(StagePurposeSchema),
	audience: nullish(pipe(string(), maxLength(STUDIO_PROCESS_MAX_AUDIENCE_CHARS))),
	/** Legacy single tool, accepted for one release: means `tools: [tool]`. */
	tool: nullish(ProcessToolSchema),
	/** Unticking a tool that still has activities in the stage is refused. */
	tools: nullish(
		pipe(array(ProcessToolSchema), minLength(1), maxLength(STUDIO_PROCESS_MAX_TOOLS_PER_STAGE)),
	),
	startsAt: nullish(TimestampSchema),
	endsAt: nullish(TimestampSchema),
	state: nullish(StageStateSchema),
	sourceStageIds: nullish(
		pipe(array(string()), maxLength(STUDIO_PROCESS_MAX_SOURCES_PER_STAGE)),
	),
	processingNote: nullish(
		pipe(string(), maxLength(STUDIO_PROCESS_MAX_PROCESSING_NOTE_CHARS)),
	),
	learned: nullish(pipe(string(), maxLength(STUDIO_PROCESS_MAX_LEARNED_CHARS))),
	skipReason: nullish(pipe(string(), maxLength(STUDIO_PROCESS_MAX_SKIP_REASON_CHARS))),
	keyNumbers: nullish(
		pipe(array(StudioKeyNumberSchema), maxLength(STUDIO_PROCESS_MAX_KEY_NUMBERS_PER_STAGE)),
	),
	outsideLinks: nullish(
		pipe(array(StudioOutsideLinkSchema), maxLength(STUDIO_PROCESS_MAX_OUTSIDE_LINKS_PER_STAGE)),
	),
});
export type StudioStagePatch = InferOutput<typeof StudioStagePatchSchema>;

export const StudioProcessStageSaveRequestSchema = object({
	organizationId: string(),
	processId: string(),
	/** Existing id to edit, or a new client-minted id (matching `STUDIO_STAGE_ID_PATTERN`, checked by the server) to create. */
	stageId: pipe(string(), minLength(1)),
	stage: StudioStagePatchSchema,
	/** Zero-based index to insert a new stage at; absent = append. */
	position: nullish(pipe(number(), integer(), minValue(0))),
});
export type StudioProcessStageSaveRequest = InferOutput<
	typeof StudioProcessStageSaveRequestSchema
>;
export interface StudioProcessStageSaveResponse {
	stageId: string;
	version: number;
}

// ─── fn_studioProcessStageRemove ───────────────────────────────────────────

export const StudioProcessStageRemoveRequestSchema = object({
	organizationId: string(),
	processId: string(),
	stageId: string(),
	/** Without this a stage that still holds activities is refused. */
	unlinkActivities: nullish(boolean()),
});
export type StudioProcessStageRemoveRequest = InferOutput<
	typeof StudioProcessStageRemoveRequestSchema
>;
export interface StudioProcessStageRemoveResponse {
	removed: boolean;
}

// ─── fn_studioProcessResolveRef ────────────────────────────────────────────

export const StudioProcessResolveRefRequestSchema = object({
	organizationId: string(),
	refs: RefsSchema,
});
export type StudioProcessResolveRefRequest = InferOutput<
	typeof StudioProcessResolveRefRequestSchema
>;

/** Read-only dry run of the link check for one pasted or picked ref. */
export interface StudioProcessResolvedRef {
	kind: InferOutput<typeof StudioProcessRefKindSchema>;
	/** The id used in URLs (statement id, the survey's head statement id, or table assignment id). */
	activityId: string;
	title: string;
	tool: InferOutput<typeof ProcessToolSchema>;
	startsAt?: number;
	endsAt?: number;
	allowed: boolean;
	/** Why it is refused, when `allowed` is false. */
	reason?: string;
}
export interface StudioProcessResolveRefResponse {
	items: StudioProcessResolvedRef[];
}

// ─── fn_studioProcessLinkActivity ──────────────────────────────────────────

export const StudioProcessLinkRefSchema = object({
	kind: StudioProcessRefKindSchema,
	id: pipe(string(), minLength(1)),
	/** Which tool the pasted link's host named; accepted only when it fits the ref. */
	tool: nullish(ProcessToolSchema),
	label: nullish(pipe(string(), maxLength(STUDIO_PROCESS_MAX_NAME_CHARS))),
});
export type StudioProcessLinkRef = InferOutput<typeof StudioProcessLinkRefSchema>;

export const StudioProcessLinkActivityRequestSchema = object({
	organizationId: string(),
	processId: string(),
	stageId: string(),
	/** All or nothing: one refused ref and none is added. A tool the stage lacks is added with it. */
	refs: pipe(
		array(StudioProcessLinkRefSchema),
		minLength(1),
		maxLength(STUDIO_PROCESS_MAX_REFS_PER_CALL),
	),
	/** Re-call with `true` after `already-exists` (activity sits in another stage). */
	move: nullish(boolean()),
});
export type StudioProcessLinkActivityRequest = InferOutput<
	typeof StudioProcessLinkActivityRequestSchema
>;
export interface StudioProcessLinkActivityResponse {
	activityIds: string[];
	version: number;
}

// ─── fn_studioProcessUnlinkActivity ────────────────────────────────────────

export const StudioProcessUnlinkActivityRequestSchema = object({
	organizationId: string(),
	processId: string(),
	stageId: string(),
	activityId: string(),
});
export type StudioProcessUnlinkActivityRequest = InferOutput<
	typeof StudioProcessUnlinkActivityRequestSchema
>;
export interface StudioProcessUnlinkActivityResponse {
	removed: boolean;
}

// ─── fn_studioActivityExport ───────────────────────────────────────────────

/**
 * Export of one question of an activity, in the Main app's admin-export format.
 * `questionId` is the activity's statement or one of a survey's questions.
 */
export const StudioActivityExportRequestSchema = object({
	organizationId: string(),
	processId: string(),
	activityId: string(),
	questionId: string(),
});
export type StudioActivityExportRequest = InferOutput<typeof StudioActivityExportRequestSchema>;
/** Same rows and meta as `FullExportResponse`. */
export type StudioActivityExportResponse = FullExportResponse;

/** Names of the eight callables, for typed `httpsCallable` wrappers. */
export const STUDIO_PROCESS_CALLABLE_NAMES = [
	'fn_studioProcessCreate',
	'fn_studioProcessUpdate',
	'fn_studioProcessStageSave',
	'fn_studioProcessStageRemove',
	'fn_studioProcessResolveRef',
	'fn_studioProcessLinkActivity',
	'fn_studioProcessUnlinkActivity',
	'fn_studioActivityExport',
] as const;
export const StudioProcessCallableNameSchema = picklist(STUDIO_PROCESS_CALLABLE_NAMES);
export type StudioProcessCallableName = InferOutput<typeof StudioProcessCallableNameSchema>;
