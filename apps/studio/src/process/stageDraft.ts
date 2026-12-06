import {
	STUDIO_STAGE_ID_PATTERN,
	type ProcessTool,
	type StagePurpose,
	type StudioProcessResolvedRef,
	type StudioProcessStage,
	type StudioStagePatch,
} from '@freedi/shared-types';

/**
 * Pure logic of the Add / edit stage step: the draft the form edits, the patch
 * the server is sent, the check of pasted links (every one of one tool, none
 * refused) and the plain sentence for each refusal. No React, no I/O.
 */

const RANDOM_ID_CHARS = 6;
const RADIX_36 = 36;
const STAGE_ID_PREFIX = 'st_';

/** A client-minted stage id (`STUDIO_STAGE_ID_PATTERN`): new stages are optimistic and a retry is idempotent. */
export function mintStageId(): string {
	const random = Math.random()
		.toString(RADIX_36)
		.slice(2, 2 + RANDOM_ID_CHARS)
		.padEnd(RANDOM_ID_CHARS, '0');
	const id = `${STAGE_ID_PREFIX}${Date.now().toString(RADIX_36)}_${random}`;

	return STUDIO_STAGE_ID_PATTERN.test(id) ? id : `${STAGE_ID_PREFIX}${random}${random}`;
}

// ─── The draft ─────────────────────────────────────────────────────────────

export interface StageDraft {
	name: string;
	purpose: StagePurpose | null;
	audience: string;
	tool: ProcessTool | null;
	/** `YYYY-MM-DD` as an `<input type="date">` holds it; empty = no date. */
	startsAt: string;
	endsAt: string;
	sourceStageIds: string[];
	processingNote: string;
}

/** A new stage: empty, with the sources ticked in advance (IA §11 rule 2). */
export function emptyDraft(defaultSources: string[]): StageDraft {
	return {
		name: '',
		purpose: null,
		audience: '',
		tool: null,
		startsAt: '',
		endsAt: '',
		sourceStageIds: defaultSources,
		processingNote: '',
	};
}

export function draftFromStage(stage: StudioProcessStage): StageDraft {
	return {
		name: stage.name,
		purpose: stage.purpose ?? null,
		audience: stage.audience ?? '',
		tool: stage.tool,
		startsAt: msToDateInput(stage.startsAt),
		endsAt: msToDateInput(stage.endsAt),
		sourceStageIds: [...stage.sourceStageIds],
		processingNote: stage.processingNote ?? '',
	};
}

/** A stage needs a name and a tool; everything else is optional. */
export function isDraftSavable(draft: StageDraft): boolean {
	return draft.name.trim().length > 0 && draft.tool !== null;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` → local midnight in ms; undefined for an empty or malformed value. */
export function dateInputToMs(value: string): number | undefined {
	const match = DATE_PATTERN.exec(value);
	if (!match) return undefined;
	const ms = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();

	return Number.isNaN(ms) ? undefined : ms;
}

const PAD_WIDTH = 2;

export function msToDateInput(ms: number | undefined): string {
	if (ms === undefined) return '';
	const date = new Date(ms);
	const pad = (n: number) => String(n).padStart(PAD_WIDTH, '0');

	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The stage patch a draft means. On create only what was filled in is sent; on
 * edit an emptied optional field is sent as `null` (clear), because an absent
 * field is "unchanged" on the server.
 */
export function buildStagePatch(draft: StageDraft, mode: 'create' | 'edit'): StudioStagePatch {
	const clearable = <T>(value: T | undefined): T | null | undefined =>
		value === undefined ? (mode === 'edit' ? null : undefined) : value;
	const startsAt = dateInputToMs(draft.startsAt);
	const endsAt = dateInputToMs(draft.endsAt);

	return {
		name: draft.name.trim(),
		tool: draft.tool,
		purpose: draft.purpose ?? undefined,
		audience: clearable(draft.audience.trim() || undefined),
		startsAt: clearable(startsAt),
		endsAt: clearable(endsAt),
		sourceStageIds: draft.sourceStageIds,
		processingNote:
			draft.sourceStageIds.length > 0
				? clearable(draft.processingNote.trim() || undefined)
				: clearable(undefined),
	};
}

// ─── Pasted links ──────────────────────────────────────────────────────────

export interface CheckedLinks {
	/** The refs the server would link: allowed, and of the stage's tool. */
	linkable: StudioProcessResolvedRef[];
	/** Refused by the server (not found, not allowed …). */
	refused: StudioProcessResolvedRef[];
	/** Allowed, but of another tool than the rest. The stage has one tool. */
	odd: StudioProcessResolvedRef[];
	/** The one tool of the linkable ones; null when there are none or none can be told. */
	tool: ProcessTool | null;
}

/**
 * Checks what `fn_studioProcessResolveRef` answered for a paste. All must be of
 * one tool (the first allowed link sets it; a majority would surprise when the
 * first is the one just pasted). Anything that breaks the rule is named, and
 * nothing is added until it is gone (IA §11 rule 1).
 */
export function checkLinks(items: readonly StudioProcessResolvedRef[]): CheckedLinks {
	const refused = items.filter((item) => !item.allowed);
	const allowed = items.filter((item) => item.allowed);
	const tool = allowed[0]?.tool ?? null;
	const odd = allowed.filter((item) => item.tool !== tool);
	const linkable = allowed.filter((item) => item.tool === tool);

	return { linkable, refused, odd, tool };
}

/** i18n key of the plain sentence for a refusal reason of the resolve callable. */
export function refusalKey(reason: string | undefined): string {
	switch (reason) {
		case 'not-found':
			return 'process.refuse.notFound';
		case 'not-in-organization':
			return 'process.refuse.notInOrganization';
		case 'unsupported':
			return 'process.refuse.unsupported';
		case 'not-teacher':
			return 'process.refuse.notTeacher';
		case 'not-host':
			return 'process.refuse.notHost';
		case 'no-questions':
			return 'process.refuse.noQuestions';
		case 'wrong-tool':
			return 'process.refuse.wrongTool';
		default:
			return 'process.refuse.generic';
	}
}

// ─── What a failed link call says ──────────────────────────────────────────

export type LinkFailure =
	/** The activity sits in another stage: offer to move it (`move: true`). */
	| { kind: 'inOtherStage'; stageId: string; activityId: string }
	/** One ref was refused: say why. */
	| { kind: 'refused'; reason: string }
	| { kind: 'unknown' };

function readDetails(error: unknown): Record<string, unknown> {
	if (typeof error !== 'object' || error === null || !('details' in error)) return {};
	const { details } = error as { details: unknown };

	return typeof details === 'object' && details !== null
		? (details as Record<string, unknown>)
		: {};
}

function readCode(error: unknown): string {
	if (typeof error !== 'object' || error === null || !('code' in error)) return '';
	const { code } = error as { code: unknown };

	return typeof code === 'string' ? code : '';
}

/** Reads `fn_studioProcessLinkActivity`'s error details (see lane B1). */
export function classifyLinkFailure(error: unknown): LinkFailure {
	const code = readCode(error);
	const details = readDetails(error);

	if (code.endsWith('already-exists') && typeof details.stageId === 'string') {
		return {
			kind: 'inOtherStage',
			stageId: details.stageId,
			activityId: typeof details.activityId === 'string' ? details.activityId : '',
		};
	}
	if (
		code.endsWith('permission-denied') ||
		code.endsWith('not-found') ||
		code.endsWith('failed-precondition')
	) {
		const reason = typeof details.reason === 'string' ? details.reason : undefined;
		if (reason) return { kind: 'refused', reason };
		if (code.endsWith('not-found')) return { kind: 'refused', reason: 'not-found' };
	}

	return { kind: 'unknown' };
}

// ─── Reading a stage on a row ──────────────────────────────────────────────

/** The first non-empty line of a text, for the one line "what we learned" on a closed row. */
export function firstLine(text: string | undefined): string {
	if (!text) return '';

	return (
		text
			.split('\n')
			.find((line) => line.trim().length > 0)
			?.trim() ?? ''
	);
}

/** "3 Dec", or "3 Dec – 10 Dec"; empty when the stage has no dates. */
export function formatDateRange(
	startsAt: number | undefined,
	endsAt: number | undefined,
	locale: string,
): string {
	const format = (ms: number) =>
		new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(ms));
	if (startsAt !== undefined && endsAt !== undefined) {
		return `${format(startsAt)} – ${format(endsAt)}`;
	}
	if (startsAt !== undefined) return format(startsAt);
	if (endsAt !== undefined) return format(endsAt);

	return '';
}
