import { LessonStepKey, Role } from '@freedi/shared-types';
import type { ClassTable, Statement } from '@freedi/shared-types';
import { sideChosen } from './rosterPrivacy';
import type { RosterSubscription } from './rosterPrivacy';

/**
 * Pure helpers of the teacher console (no Firebase, no DOM): the step rail,
 * the gate maths, the roster and the table timer line. Docs: UX section 5 + 11,
 * IA section 3 and 11.
 */

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const GATE_ROUNDING = 100;

/** Steps at which every table can be sent to the rate step at once (not Table talk: nobody rates there). */
export const ALL_TABLES_RATE_STEPS: readonly LessonStepKey[] = ['proposals'];

/**
 * Steps after the tables' work (the class rates every proposal, votes, then reads the
 * summary): a table card then only shows who sits there. Its "now" line, timer and
 * next-step button are the state of the LAST table step (often "talking, time over"),
 * which the class has left.
 */
export const TABLES_DONE_STEPS: readonly LessonStepKey[] = ['allProposals', 'vote', 'summary'];

export function tablesAreDone(stepKey: LessonStepKey): boolean {
	return TABLES_DONE_STEPS.includes(stepKey);
}

/**
 * Arriving at Proposals from an earlier step: the table clocks of Table talk are
 * stale there ("time over" before anyone spoke). Every table is cleared once, so
 * each speaker's minute at Proposals starts from the beginning (IA 17.14).
 */
export function clearsTableClocksOnEnter(
	fromIndex: number,
	toIndex: number,
	steps: readonly LessonStepKey[],
): boolean {
	return steps[toIndex] === 'proposals' && fromIndex < toIndex;
}

/** Steps whose opening seats the class at tables when it has no tables yet (IA 25.3). */
const SPLIT_ON_ENTER_STEPS: readonly LessonStepKey[] = ['tables', 'tableTalk'];

/**
 * A forward move into the tables step or Table talk with no tables yet: the
 * class is split automatically. A back move, or a class that already has
 * tables (a manual split, "חלוקה מחדש"), is left alone.
 */
export function splitsTablesOnEnter(
	fromIndex: number,
	toIndex: number,
	steps: readonly LessonStepKey[],
	hasTables: boolean,
): boolean {
	const target = steps[toIndex];

	return !hasTables && fromIndex < toIndex && !!target && SPLIT_ON_ENTER_STEPS.includes(target);
}

export type RailState = 'done' | 'current' | 'upcoming';

export interface RailStep {
	index: number;
	key: LessonStepKey;
	state: RailState;
}

export function railSteps(keys: readonly LessonStepKey[], currentIndex: number): RailStep[] {
	return keys.map((key, index) => ({
		index,
		key,
		state: index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'upcoming',
	}));
}

export type ForwardControl = { kind: 'next'; nextIndex: number } | { kind: 'end' };

/** The ONE forward control: open the next step, or end the lesson at the last one. */
export function forwardControl(currentIndex: number, stepCount: number): ForwardControl {
	return currentIndex + 1 < stepCount
		? { kind: 'next', nextIndex: currentIndex + 1 }
		: { kind: 'end' };
}

/** Lesson clock text: "12:28" under an hour, "1:02:28" from an hour on. */
export function formatClock(elapsedMs: number): string {
	const total = Math.max(0, Math.floor(elapsedMs / MS_PER_SECOND));
	const hours = Math.floor(total / SECONDS_PER_HOUR);
	const minutes = Math.floor((total % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
	const seconds = total % SECONDS_PER_MINUTE;

	const mmss = [minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');

	return hours > 0 ? `${hours}:${mmss}` : mmss;
}

/** "0:42" for the speaker timer. */
export function formatSpeakerTime(ms: number): string {
	const total = Math.ceil(Math.max(0, ms) / MS_PER_SECOND);

	return `${Math.floor(total / SECONDS_PER_MINUTE)}:${String(total % SECONDS_PER_MINUTE).padStart(2, '0')}`;
}

/** Plenum is on when the challenge question's roundPhase is 'improve'. */
export function isPlenum(challenge: Statement | null | undefined): boolean {
	return challenge?.statementSettings?.roundPhase === 'improve';
}

export function isBallotFrozen(challenge: Statement | null | undefined): boolean {
	return typeof challenge?.statementSettings?.ballot?.frozenAt === 'number';
}

/** The teacher paused the vote: nobody votes or changes a vote until it resumes. */
export function isBallotPaused(challenge: Statement | null | undefined): boolean {
	return typeof challenge?.statementSettings?.ballot?.pausedAt === 'number';
}

export function isBallotClosed(challenge: Statement | null | undefined): boolean {
	return typeof challenge?.statementSettings?.ballot?.closedAt === 'number';
}

// ---- gate rows -------------------------------------------------------------

export interface GateRow {
	id: string;
	text: string;
	consensus: number;
	passed: boolean;
	/** How far below the gate (0 when passed). */
	gap: number;
}

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

/** One row per visible option, highest consensus first. */
export function gateRows(options: readonly Statement[], gate: number): GateRow[] {
	return options
		.filter((o) => o.hide !== true)
		.map((o) => {
			const consensus = typeof o.consensus === 'number' ? o.consensus : 0;
			const passed = consensus >= gate;

			return {
				id: o.statementId,
				text: o.statement,
				consensus,
				passed,
				gap: passed ? 0 : Math.round((gate - consensus) * GATE_ROUNDING) / GATE_ROUNDING,
			};
		})
		.sort((a, b) => b.consensus - a.consensus || a.id.localeCompare(b.id));
}

// ---- roster ----------------------------------------------------------------

/** A student as the teacher views get them: whether they chose a side, never which (Trello btMVQMM5). */
export interface RosterStudent {
	uid: string;
	name: string;
	chosen: boolean;
	tableId: string | null;
}

/**
 * The students who are in: with a name, and whose seat did not move to another device. The
 * teacher and other admins are not students.
 */
export function rosterStudents(roster: readonly RosterSubscription[]): RosterStudent[] {
	return roster
		.filter((sub) => isStudentSub(sub) && sub.user?.displayName?.trim())
		.map((sub) => ({
			uid: sub.userId,
			name: sub.user?.displayName?.trim() ?? '',
			chosen: sideChosen(sub),
			tableId: sub.tableId ?? null,
		}))
		.sort((a, b) => a.name.localeCompare(b.name) || a.uid.localeCompare(b.uid));
}

const isStudentSub = ({ role, seatMovedAt }: RosterSubscription): boolean =>
	role !== Role.admin && role !== Role.creator && typeof seatMovedAt !== 'number';

/** Phones that came in and have not saved a name yet. */
export function namelessCount(roster: readonly RosterSubscription[]): number {
	return roster.filter((sub) => isStudentSub(sub) && !sub.user?.displayName?.trim()).length;
}

/** Students who sit at none of the existing tables. */
export function unplacedStudents(
	students: readonly RosterStudent[],
	tables: readonly ClassTable[],
): RosterStudent[] {
	const seated = new Set(tables.flatMap((tb) => tb.memberUids));

	return students.filter((s) => !seated.has(s.uid));
}

// ---- table timer line ------------------------------------------------------

export type TimerLine =
	| { kind: 'none' }
	| { kind: 'running'; ms: number; fraction: number; speakerUid: string }
	| { kind: 'over'; speakerUid: string };

/** The card's timer line from the table doc and the remaining ms (null = no clock). */
export function timerLine(table: ClassTable, remaining: number | null, totalMs: number): TimerLine {
	if (table.step !== 'talk' || !table.speakerUid || remaining === null) return { kind: 'none' };
	if (remaining <= 0) return { kind: 'over', speakerUid: table.speakerUid };

	return {
		kind: 'running',
		ms: remaining,
		fraction: clamp01(remaining / totalMs),
		speakerUid: table.speakerUid,
	};
}

/** i18n key of the table's "now" line. */
export function tableStepKey(table: ClassTable, plenum: boolean): string {
	if (plenum) return 'console.now_plenum';

	return `console.now_${table.step}`;
}
