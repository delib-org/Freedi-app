import type { ClassTable } from '@freedi/shared-types';
import type { Mate } from './c3Logic';

/**
 * Small pure rules shared by the table screens: the turn count in the header,
 * names, and the reason a callable was refused. The
 * eight states of Table talk live in tableTalkState.ts. No Firebase, no DOM.
 */

/**
 * "Turn n of max": one turn per device member who has not passed on asking.
 * With own questions off, `questionCap` (the number of teacher questions) caps
 * it too: a table cannot have more turns than questions (IA 25.2).
 */
export function maxTurns(table: ClassTable, questionCap: number | null = null): number {
	const passed = new Set(table.passedAskingUids ?? []);
	const kept = table.memberUids.filter((uid) => !passed.has(uid)).length;
	const capped = questionCap === null ? kept : Math.min(kept, questionCap);

	return Math.max(capped, table.turn);
}

/** The not-yet tablemates' names, in the order given. */
export function namesOf(
	uids: readonly string[],
	mates: readonly Mate[],
	someone: string,
): string[] {
	return uids.map((uid) => mates.find((mate) => mate.uid === uid)?.name ?? someone);
}

/** Why a call was refused, when the engine says it (HttpsError `details.reason`). */
export function refusalReason(error: unknown): string | null {
	if (typeof error !== 'object' || error === null || !('details' in error)) return null;
	const details = (error as { details?: unknown }).details;
	if (typeof details !== 'object' || details === null || !('reason' in details)) return null;
	const reason = (details as { reason?: unknown }).reason;

	return typeof reason === 'string' ? reason : null;
}

/**
 * Refusals that only mean "someone was first": the table doc already shows the
 * winner, so the client swallows them (a quiet line names who won).
 */
export const RACE_REASONS: ReadonlySet<string> = new Set([
	'turn-claimed',
	'floor-taken',
	'talk-not-over',
	'already-asked',
	'already-passed',
	'already-answered',
	'others-first',
	'minute-over',
	'not-speaker',
	'turns-done',
	// "Move on" tapped just after the table moved on without it.
	'not-talking',
	'already-moved',
	// The pen (Proposals): someone took it first, the table moved on, or a stale tap.
	'pen-taken',
	'not-writing',
	'already-written',
	'no-pen',
]);

/** Is this refusal one the screen swallows? */
export function isRaceRefusal(error: unknown): boolean {
	const reason = refusalReason(error);

	return reason !== null && RACE_REASONS.has(reason);
}

/**
 * A refusal the app is built to meet, so it is not reported as a failure: a lost race, or a
 * question a tablemate used first (the screen says so and asks for another one).
 */
export function isExpectedRefusal(error: unknown): boolean {
	return isRaceRefusal(error) || refusalReason(error) === 'question-used';
}

/** Tables already exist: the callable refuses a split without `replace` (a race with another tab). */
export function isAlreadySplit(error: unknown): boolean {
	return (error as { code?: unknown } | null)?.code === 'functions/already-exists';
}
