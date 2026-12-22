/**
 * One timing trace per student entry (S1, "Phase 0 row 0c").
 *
 * A student's entry runs from the first script byte to the first screen of the game, through
 * about ten requests to five servers. Nobody knew which of them ate the minute a class once
 * waited, so every stage stamps a time here and the whole list is sent to Sentry once, when the
 * entry ends: on the first step screen, on a failure, or on the overall timeout.
 *
 * What is never in a trace: the class code, a name, anything typed. Only stage names, times in
 * milliseconds since the page started, the kind of entry, the outcome and the connection type.
 *
 * To add a stage (the needs game adds "game doc read"): append it to `ENTRY_STAGES` in the order
 * it normally happens. Nothing else changes: the report, the "stuck in" stage and the tests all
 * read that one list.
 */
import { captureEntryTrace } from '@/lib/sentry';

/** Every stage of an entry, in the order it normally happens. */
export const ENTRY_STAGES = [
	'scriptStart',
	'languageReady',
	'appCheck',
	'signedIn',
	'codeResolved',
	'lessonRead',
	'gameRead',
	'firstStepScreen',
] as const;

export type EntryStage = (typeof ENTRY_STAGES)[number];

/** Stages that belong to the page, not to one entry: they stay when a second entry starts. */
const PAGE_STAGES: readonly EntryStage[] = ['scriptStart', 'languageReady', 'appCheck', 'signedIn'];

/** `codeResolved` exists only when the student typed or scanned a six-digit code. */
const CODE_ONLY_STAGES: readonly EntryStage[] = ['codeResolved'];

/** `gameRead` exists only in a needs game, whose step is on a doc of its own. */
const GAME_ONLY_STAGES: readonly EntryStage[] = ['gameRead'];

/** How the student came: a link (`/m/`), a typed or scanned code (`/c/`), or the code box and then a code. */
export type EntryKind = 'link' | 'code' | 'typedCode';

export type EntryOutcome = 'ok' | 'error' | 'timeout' | 'abandoned';

/**
 * How the App Check token ended: got one, gave up waiting (T1), the host does not use it, or
 * `deferred`: a student's entry does not ask for one (lib/appCheck.ts).
 */
export type AppCheckOutcome = 'deferred' | 'token' | 'timeout' | 'off' | 'failed';

export interface ConnectionInfo {
	effectiveType: string;
	saveData: boolean;
	/** Estimated downlink in Mbps, 0 when the browser does not say. */
	downlink: number;
}

export interface EntryTraceReport {
	kind: EntryKind;
	outcome: EntryOutcome;
	/** The first expected stage that never happened; null on success. */
	stuckAt: EntryStage | null;
	/** Milliseconds since the page started, per stage that happened. */
	stages: Partial<Record<EntryStage, number>>;
	appCheck: AppCheckOutcome | null;
	/** Milliseconds from the start of the entry to its end. */
	totalMs: number;
	connection: ConnectionInfo;
}

export interface EntryTraceDeps {
	now: () => number;
	connection: () => ConnectionInfo;
	send: (report: EntryTraceReport) => void;
}

interface NetworkInformationLike {
	effectiveType?: string;
	saveData?: boolean;
	downlink?: number;
}

/** The entry a first path opens, or null when it is not a student entry (the front door, a teacher route). */
export function entryKindOfPath(pathname: string): EntryKind | null {
	if (pathname.startsWith('/c/')) return 'code';
	if (pathname.startsWith('/m/') || pathname.startsWith('/seat/')) return 'link';

	return null;
}

export function readConnection(): ConnectionInfo {
	const info = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;

	return {
		effectiveType: info?.effectiveType ?? 'unknown',
		saveData: info?.saveData === true,
		downlink: typeof info?.downlink === 'number' ? info.downlink : 0,
	};
}

/** The stage a stuck entry was waiting for: the first expected one that never happened. */
export function stuckStageOf(
	stages: Partial<Record<EntryStage, number>>,
	kind: EntryKind,
	readsGame = false,
): EntryStage | null {
	for (const stage of ENTRY_STAGES) {
		if (kind === 'link' && CODE_ONLY_STAGES.includes(stage)) continue;
		if (!readsGame && GAME_ONLY_STAGES.includes(stage)) continue;
		if (stages[stage] === undefined) return stage;
	}

	return null;
}

export function createEntryTracer(deps: EntryTraceDeps) {
	let marks: Partial<Record<EntryStage, number>> = {};
	let appCheck: AppCheckOutcome | null = null;
	let kind: EntryKind | null = null;
	let startedAt = 0;
	let sent = false;
	let readsGame = false;
	const endListeners = new Set<() => void>();

	function notifyEnd(): void {
		for (const listener of [...endListeners]) listener();
	}

	/** Run `listener` when the entry ends, whichever way. It runs at once when no entry is on. */
	function onEnd(listener: () => void): void {
		if (kind === null || sent) listener();
		else endListeners.add(listener);
	}

	/** Stamp a stage, once; the first time wins. */
	function mark(stage: EntryStage): void {
		if (marks[stage] === undefined) marks[stage] = Math.round(deps.now());
	}

	function markAppCheck(outcome: AppCheckOutcome): void {
		if (appCheck === null) appCheck = outcome;
		mark('appCheck');
	}

	/**
	 * A student entry starts. Called once for a link or a scanned code (at script start) and once
	 * more for a typed code. A new entry forgets the entry stages of the one before it.
	 */
	function begin(entryKind: EntryKind): void {
		if (kind !== null && !sent) return;
		const kept: Partial<Record<EntryStage, number>> = {};
		for (const stage of PAGE_STAGES) {
			const value = marks[stage];
			if (value !== undefined) kept[stage] = value;
		}
		marks = kept;
		readsGame = false;
		kind = entryKind;
		sent = false;
		startedAt = entryKind === 'typedCode' ? Math.round(deps.now()) : 0;
	}

	function send(outcome: EntryOutcome): void {
		if (kind === null || sent) return;
		sent = true;
		deps.send({
			kind,
			outcome,
			stuckAt: outcome === 'ok' ? null : stuckStageOf(marks, kind, readsGame),
			stages: { ...marks },
			appCheck,
			totalMs: Math.max(0, Math.round(deps.now()) - startedAt),
			connection: deps.connection(),
		});
		notifyEnd();
	}

	/** The lesson is a needs game: its game doc is one more thing this entry waits for. */
	function expectGame(): void {
		readsGame = true;
	}

	/** The student sees the first screen of the game. */
	function finish(): void {
		if (kind === null || sent) return;
		mark('firstStepScreen');
		send('ok');
	}

	/** The entry failed, ran out of time, or the student left while it waited. */
	function fail(outcome: Exclude<EntryOutcome, 'ok'>): void {
		send(outcome);
	}

	/** Not an entry after all (a teacher opened the link, an unknown code, a link that is no lesson): send nothing. */
	function cancel(): void {
		if (kind === null || sent) return;
		sent = true;
		notifyEnd();
	}

	function reached(stage: EntryStage): boolean {
		return marks[stage] !== undefined;
	}

	function isActive(): boolean {
		return kind !== null && !sent;
	}

	return { mark, markAppCheck, begin, expectGame, finish, fail, cancel, isActive, onEnd, reached };
}

/**
 * Where a finished trace goes: Sentry, and the page's own `<html>` as `data-entry` (ready or failed) and
 * `data-entry-trace` (the report as JSON), so a test or a person with the dev tools can read it too.
 */
function sendReport(report: EntryTraceReport): void {
	document.documentElement.dataset.entry = report.outcome === 'ok' ? 'ready' : 'failed';
	document.documentElement.dataset.entryTrace = JSON.stringify(report);
	captureEntryTrace(report);
}

const tracer = createEntryTracer({
	now: () => performance.now(),
	connection: readConnection,
	send: sendReport,
});

export const markEntryStage = tracer.mark;
export const markAppCheckOutcome = tracer.markAppCheck;
export const beginEntry = tracer.begin;
export const expectGameRead = tracer.expectGame;
export const failEntry = tracer.fail;
export const cancelEntry = tracer.cancel;
export const isEntryActive = tracer.isActive;
export const onEntryEnd = tracer.onEnd;
export const hasEntryStage = tracer.reached;
export const finishEntry = tracer.finish;
