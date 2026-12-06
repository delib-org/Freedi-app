import { HttpsError } from 'firebase-functions/v2/https';
import {
	STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE,
	STUDIO_PROCESS_MAX_NAME_CHARS,
	STUDIO_PROCESS_MAX_STAGES,
	STUDIO_STAGE_ID_PATTERN,
	type StudioKeyNumber,
	type StudioOutsideLink,
	type StudioProcess,
	type StudioProcessActivityRef,
	type StudioProcessStage,
	type StudioStagePatch,
	type ProcessTool,
	stageTools,
	toolOfRef,
	withTools,
} from '@freedi/shared-types';
import { cleanText, nullToUndefined } from './requestHelpers';

/**
 * Pure changes to a reconciled process draft. Nothing here reads or writes
 * Firestore: the callables resolve what needs I/O first, then hand the
 * result in. A throw is a refusal (an HttpsError) and aborts the transaction.
 */

/** Longest URL stored for an outside link (a Firebase download URL is long). */
const MAX_URL_CHARS = 2048;
/** Longest key-number id and outside-link id. */
const MAX_ITEM_ID_CHARS = 64;
const HTTP_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

export interface StageSaveContext {
	uid: string;
	now: number;
	organizationId: string;
	processId: string;
}

export function findStage(process: StudioProcess, stageId: string): StudioProcessStage | undefined {
	return process.stages.find((stage) => stage.stageId === stageId);
}

// ─── Stage fields ──────────────────────────────────────────────────────────

/** A field a save may clear: absent = unchanged, null = clear, text is trimmed (empty clears). */
function applyClearable<K extends 'audience' | 'processingNote' | 'learned' | 'skipReason'>(
	stage: StudioProcessStage,
	key: K,
	value: string | null | undefined,
): void {
	if (value === undefined) return;
	const text = value === null ? '' : cleanText(value);
	if (text) stage[key] = text;
	else delete stage[key];
}

function applyDate(
	stage: StudioProcessStage,
	key: 'startsAt' | 'endsAt',
	value: number | null | undefined,
): void {
	if (value === undefined) return;
	if (value === null) delete stage[key];
	else stage[key] = value;
}

function applySources(
	process: StudioProcess,
	stage: StudioProcessStage,
	sourceStageIds: string[] | null | undefined,
): void {
	if (sourceStageIds === undefined) return;
	const unique = Array.from(new Set(sourceStageIds ?? []));
	for (const sourceId of unique) {
		if (sourceId === stage.stageId) {
			throw new HttpsError('invalid-argument', 'A stage cannot be its own source');
		}
		if (!findStage(process, sourceId)) {
			throw new HttpsError('invalid-argument', 'A source stage does not exist in this process');
		}
	}
	stage.sourceStageIds = unique;
}

function applyKeyNumbers(
	stage: StudioProcessStage,
	keyNumbers: StudioKeyNumber[] | null | undefined,
): void {
	if (keyNumbers === undefined) return;
	const seen = new Set<string>();
	const next = (keyNumbers ?? []).map((item) => {
		const id = cleanText(item.id);
		const caption = cleanText(item.caption);
		if (!id || id.length > MAX_ITEM_ID_CHARS || seen.has(id)) {
			throw new HttpsError('invalid-argument', 'Each key number needs its own id');
		}
		if (!caption) throw new HttpsError('invalid-argument', 'Each key number needs a caption');
		if (!Number.isFinite(item.value)) {
			throw new HttpsError('invalid-argument', 'A key number must be a finite number');
		}
		seen.add(id);

		return { id, caption, value: item.value };
	});
	stage.keyNumbers = next;
}

/** A link a person will click: http(s) only, so a `javascript:` URL never reaches an anchor. */
function assertWebUrl(url: string): void {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		throw new HttpsError('invalid-argument', 'A link is not a valid web address');
	}
	if (!HTTP_PROTOCOLS.has(parsed.protocol) || url.length > MAX_URL_CHARS) {
		throw new HttpsError('invalid-argument', 'A link is not a valid web address');
	}
}

function applyOutsideLinks(
	stage: StudioProcessStage,
	incoming: StudioOutsideLink[] | null | undefined,
	ctx: StageSaveContext,
): void {
	if (incoming === undefined) return;
	const known = new Map(stage.outsideLinks.map((link) => [link.id, link]));
	const storagePrefix = `studioProcesses/${ctx.organizationId}/${ctx.processId}/`;
	const seen = new Set<string>();

	stage.outsideLinks = (incoming ?? []).map((item) => {
		const id = cleanText(item.id);
		const label = cleanText(item.label);
		if (!id || id.length > MAX_ITEM_ID_CHARS || seen.has(id)) {
			throw new HttpsError('invalid-argument', 'Each outside link needs its own id');
		}
		if (!label) throw new HttpsError('invalid-argument', 'Each outside link needs a label');
		seen.add(id);
		assertWebUrl(item.url);

		const link: StudioOutsideLink = {
			id,
			kind: item.kind,
			label,
			url: item.url,
			// Who added it and when is the server's word, never the client's.
			addedBy: known.get(id)?.addedBy ?? ctx.uid,
			addedAt: known.get(id)?.addedAt ?? ctx.now,
		};
		if (item.kind === 'file') {
			const path = item.storagePath ?? '';
			if (!path.startsWith(storagePrefix) || path.includes('..') || path.length > MAX_URL_CHARS) {
				throw new HttpsError('invalid-argument', 'A file must be stored under this process');
			}
			link.storagePath = path;
		}

		return link;
	});
}

function newStage(
	process: StudioProcess,
	stageId: string,
	patch: StudioStagePatch,
): StudioProcessStage {
	if (!STUDIO_STAGE_ID_PATTERN.test(stageId)) {
		throw new HttpsError('invalid-argument', 'Invalid stage id');
	}
	if (process.stages.length >= STUDIO_PROCESS_MAX_STAGES) {
		throw new HttpsError('resource-exhausted', 'This process has too many stages');
	}
	const name = cleanText(nullToUndefined(patch.name) ?? '');
	const tools = requestedTools(patch);
	if (!name) throw new HttpsError('invalid-argument', 'A new stage needs a name');
	if (!tools) throw new HttpsError('invalid-argument', 'A new stage needs a tool');

	return withTools(
		{
			stageId,
			name,
			// Entering a process that already happened: stages default to closed.
			state: nullToUndefined(patch.state) ?? (process.alreadyHappened ? 'closed' : 'planned'),
			sourceStageIds: [],
			keyNumbers: [],
			activities: [],
			outsideLinks: [],
		},
		tools,
	);
}

function applyName(stage: StudioProcessStage, name: string | null | undefined): void {
	if (name === undefined || name === null) return;
	const text = cleanText(name);
	if (!text || text.length > STUDIO_PROCESS_MAX_NAME_CHARS) {
		throw new HttpsError('invalid-argument', 'A stage needs a name');
	}
	stage.name = text;
}

/** The tools a patch asks for: `tools`, else the legacy single `tool` as a one-item list. */
function requestedTools(patch: StudioStagePatch): ProcessTool[] | undefined {
	const tools = nullToUndefined(patch.tools);
	if (tools) return Array.from(new Set(tools));
	const tool = nullToUndefined(patch.tool);

	return tool ? [tool] : undefined;
}

/** A reference's tool as the server knows it: its hint or kind, else the stage's first tool. */
function activityToolOf(
	stage: StudioProcessStage,
	ref: StudioProcessActivityRef,
): ProcessTool | undefined {
	return toolOfRef(ref) ?? stage.tools?.[0] ?? stage.tool;
}

/**
 * Sets the stage's tools. Ticking is for planning; a tool may be dropped only
 * while no activity in the stage runs on it (the tools come from the links).
 * The legacy `tool` is kept as `tools[0]` for older readers.
 */
function applyTools(stage: StudioProcessStage, patch: StudioStagePatch): void {
	const desired = requestedTools(patch);
	if (!desired) return;
	const held = new Set(
		stage.activities.flatMap((ref) => {
			const tool = activityToolOf(stage, ref);

			return tool ? [tool] : [];
		}),
	);
	const dropped = Array.from(held).find((tool) => !desired.includes(tool));
	if (dropped) {
		throw new HttpsError(
			'failed-precondition',
			'A tool can be removed only while the stage has no activities on it',
			{ tool: dropped, reason: 'tool-in-use' },
		);
	}
	withTools(stage, desired);
}

function applyPurpose(
	stage: StudioProcessStage,
	purpose: StudioProcessStage['purpose'] | null | undefined,
): void {
	if (purpose === undefined) return;
	if (purpose === null) delete stage.purpose;
	else stage.purpose = purpose;
}

function place(process: StudioProcess, stage: StudioProcessStage, position?: number): void {
	const current = process.stages.indexOf(stage);
	if (current >= 0) process.stages.splice(current, 1);
	const index =
		position === undefined ? process.stages.length : Math.min(position, process.stages.length);
	process.stages.splice(index, 0, stage);
}

/**
 * Upsert one stage. An absent field is unchanged, `null` clears. The server
 * owns `stageId` and `activities`: they are never read from the patch.
 */
export function applyStageSave(
	process: StudioProcess,
	stageId: string,
	patch: StudioStagePatch,
	position: number | undefined,
	ctx: StageSaveContext,
): { created: boolean } {
	const existing = findStage(process, stageId);
	const stage = existing ?? newStage(process, stageId, patch);

	if (existing) {
		applyName(stage, patch.name);
		const state = nullToUndefined(patch.state);
		if (state && state !== stage.state) {
			stage.state = state;
			if (state !== 'skipped' && patch.skipReason === undefined) delete stage.skipReason;
		}
	}
	applyTools(stage, patch);
	applyPurpose(stage, patch.purpose);
	applyClearable(stage, 'audience', patch.audience);
	applyClearable(stage, 'processingNote', patch.processingNote);
	applyClearable(stage, 'learned', patch.learned);
	applyClearable(stage, 'skipReason', patch.skipReason);
	applyDate(stage, 'startsAt', patch.startsAt);
	applyDate(stage, 'endsAt', patch.endsAt);
	if (stage.startsAt !== undefined && stage.endsAt !== undefined && stage.endsAt < stage.startsAt) {
		throw new HttpsError('invalid-argument', 'A stage cannot end before it starts');
	}
	applySources(process, stage, patch.sourceStageIds);
	applyKeyNumbers(stage, patch.keyNumbers);
	applyOutsideLinks(stage, patch.outsideLinks, ctx);

	if (!existing) place(process, stage, nullToUndefined(position));
	else if (position !== undefined && position !== null) place(process, stage, position);

	// The first stage opened moves a planning process to running.
	if (stage.state === 'open' && process.status === 'planning') process.status = 'running';

	return { created: !existing };
}

// ─── Removal and detaching ─────────────────────────────────────────────────

/** Takes an activity out of the process's own bookkeeping so a derived stage is not re-created. */
export function detachIfAnchored(
	process: StudioProcess,
	activityId: string,
	anchored: ReadonlySet<string>,
): void {
	if (!anchored.has(activityId)) return;
	process.detachedActivityIds = Array.from(
		new Set([...(process.detachedActivityIds ?? []), activityId]),
	);
}

/** Drops a removed stage from every other stage's sources. */
function forgetStage(process: StudioProcess, stageId: string): void {
	for (const stage of process.stages) {
		stage.sourceStageIds = stage.sourceStageIds.filter((id) => id !== stageId);
	}
}

/**
 * Removes a stage. A stage that still holds activities is refused unless the
 * caller said to unlink them. Idempotent: a stage that is gone is `removed: false`.
 */
export function applyStageRemove(
	process: StudioProcess,
	stageId: string,
	unlinkActivities: boolean,
	anchored: ReadonlySet<string>,
): { removed: boolean; unlinked: StudioProcessActivityRef[] } {
	const stage = findStage(process, stageId);
	if (!stage) return { removed: false, unlinked: [] };
	if (stage.activities.length > 0 && !unlinkActivities) {
		throw new HttpsError(
			'failed-precondition',
			'This stage still holds activities; unlink them first',
		);
	}

	const unlinked = [...stage.activities];
	unlinked.forEach((ref) => detachIfAnchored(process, ref.activityId, anchored));
	process.stages = process.stages.filter((candidate) => candidate.stageId !== stageId);
	forgetStage(process, stageId);

	return { removed: true, unlinked };
}

// ─── Linking ───────────────────────────────────────────────────────────────

/** A reference ready to store: what resolve gave, plus who and when. */
export interface LinkEntry {
	/** The stored body, or null when the entry only relabels a reference already in the stage. */
	ref: StudioProcessActivityRef | null;
	/** `kind` + `id` as the caller sent them, to find a reference already in the stage. */
	kind: StudioProcessActivityRef['kind'];
	inputId: string;
	/** undefined = leave the label; '' clears it. */
	label: string | undefined;
}

/** Whether a stored reference is the one a pasted `kind` + `id` names. */
export function refMatches(
	ref: StudioProcessActivityRef,
	kind: StudioProcessActivityRef['kind'],
	id: string,
): boolean {
	if (ref.kind !== kind) return false;
	switch (ref.kind) {
		case 'statement':
			return ref.statementId === id;
		case 'survey':
			return ref.surveyId === id;
		case 'tableAssignment':
			return ref.tableAssignmentId === id;
	}
}

function setLabel(ref: StudioProcessActivityRef, label: string | undefined): void {
	if (label === undefined) return;
	const text = cleanText(label);
	if (text) ref.label = text;
	else delete ref.label;
}

/**
 * Adds references to a stage, all or nothing (the draft is only kept if this
 * returns). A reference already in this stage only has its label updated. One
 * that sits in another stage is refused with `already-exists` unless `move`.
 */
export function applyLink(
	process: StudioProcess,
	stageId: string,
	entries: readonly LinkEntry[],
	move: boolean,
): string[] {
	const stage = findStage(process, stageId);
	if (!stage) throw new HttpsError('not-found', 'Stage not found');
	const activityIds: string[] = [];

	for (const entry of entries) {
		const here =
			stage.activities.find((ref) => refMatches(ref, entry.kind, entry.inputId)) ??
			(entry.ref
				? stage.activities.find((ref) => ref.activityId === entry.ref?.activityId)
				: undefined);
		if (here) {
			setLabel(here, entry.label);
			activityIds.push(here.activityId);
			continue;
		}
		if (!entry.ref) {
			// Classified as "already here" before the transaction, gone since.
			throw new HttpsError('aborted', 'The stage changed while linking; please try again');
		}
		const ref = structuredClone(entry.ref);
		const elsewhere = process.stages.find((other) =>
			other.activities.some((candidate) => candidate.activityId === ref.activityId),
		);
		if (elsewhere) {
			if (!move) {
				throw new HttpsError('already-exists', 'That activity is already in another stage', {
					stageId: elsewhere.stageId,
					activityId: ref.activityId,
				});
			}
			elsewhere.activities = elsewhere.activities.filter(
				(candidate) => candidate.activityId !== ref.activityId,
			);
		}
		if (stage.activities.length >= STUDIO_PROCESS_MAX_ACTIVITIES_PER_STAGE) {
			throw new HttpsError('resource-exhausted', 'This stage holds too many activities');
		}
		setLabel(ref, entry.label);
		stage.activities.push(ref);
		activityIds.push(ref.activityId);
	}

	// Linking an activity of a tool the stage lacks adds that tool (the same transaction).
	const known = stageTools(stage);
	const added = stage.activities.flatMap((ref) =>
		ref.tool && !known.includes(ref.tool) ? [ref.tool] : [],
	);
	if (added.length > 0) withTools(stage, [...known, ...added]);
	else if (!stage.tools) withTools(stage, known);

	// Moving an anchored activity back into a stage cancels a past detach.
	if (process.detachedActivityIds?.length) {
		process.detachedActivityIds = process.detachedActivityIds.filter(
			(id) => !activityIds.includes(id),
		);
	}

	return activityIds;
}

/** Removes one reference from a stage; undefined when it was not there (idempotent). */
export function applyUnlink(
	process: StudioProcess,
	stageId: string,
	activityId: string,
	anchored: ReadonlySet<string>,
): StudioProcessActivityRef | undefined {
	const stage = findStage(process, stageId);
	const ref = stage?.activities.find((candidate) => candidate.activityId === activityId);
	if (!stage || !ref) return undefined;
	stage.activities = stage.activities.filter((candidate) => candidate.activityId !== activityId);
	detachIfAnchored(process, activityId, anchored);

	return ref;
}
