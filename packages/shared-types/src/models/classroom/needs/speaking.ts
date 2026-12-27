import { CLOCK_STATE, effectiveNow } from './clock';
import type { GameClock } from './clock';

/**
 * Needs game: who speaks now in a round, derived on every phone with no write
 * (architecture 3.4, brief D14). Inputs a phone already has: the part's start, the
 * group's member order (server-written; a latecomer is appended) and the plan.
 */

export interface SpeakerInput {
	/** From the game clock, already shifted by stop / run. */
	partStartedAt: number;
	/** Server now, or `clock.stoppedAt` while the clock stands (use `speakerFromClock`). */
	now: number;
	/** The round's PLANNED length, not the extended end: "+ דקה" never moves the slots. */
	plannedMs: number;
	/** What each student may speak (rules.speakSeconds in ms). */
	speakMs: number;
	/** Between two turns, for the next student to prepare. Default: none. */
	gapMs?: number;
	memberUids: readonly string[];
	/**
	 * How many members at the END of `memberUids` were seated after this part started.
	 * They do not change the slot length, so the current speaker never moves; they speak
	 * after the others, with the same slot, only while the round is still running.
	 */
	lateCount?: number;
	/** Server moment the round ends, with "+ דקה" added. Default: start + plannedMs (no room for latecomers). */
	endsAt?: number;
}

export interface Speaker {
	/** null = nobody: everyone has spoken (open talk), or there is nobody to speak. */
	speakerUid: string | null;
	/** The turn did not start yet: `speakerUid` prepares until `endsAt`. */
	preparing: boolean;
	/** Server moment this speaker's slot (or the time to prepare) ends; 0 when nobody speaks. */
	endsAt: number;
	index: number;
	/** Length of one slot. */
	slotMs: number;
	/** True once every member has had a slot. */
	openTalk: boolean;
}

/**
 * Slot of one speaker: the speaking time, or less when the round is too short for the group. A group
 * of three among pairs shares the pairs' round, so it ends with them.
 */
export function slotMsOf(
	plannedMs: number,
	speakMs: number,
	members: number,
	gapMs: number = 0,
): number {
	if (members <= 0) return Math.max(1, speakMs);
	const talkMs = plannedMs - (members - 1) * gapMs;

	return Math.max(1, Math.min(speakMs, Math.floor(talkMs / members)));
}

/** Whose minute it is at `now`. Before the part starts the first member is next. */
export function speakerAt(input: SpeakerInput): Speaker {
	const members = input.memberUids.length;
	const gapMs = Math.max(0, input.gapMs ?? 0);
	// At least one member is on time; a count above the group is read as "all but one".
	const late =
		members > 0 ? Math.min(Math.max(0, Math.floor(input.lateCount ?? 0)), members - 1) : 0;
	const slotMs = slotMsOf(input.plannedMs, input.speakMs, members - late, gapMs);
	const nobody = { speakerUid: null, preparing: false, endsAt: 0, slotMs };
	if (members === 0) return { ...nobody, index: 0, openTalk: false };
	const elapsed = Math.max(0, input.now - input.partStartedAt);
	const turnMs = slotMs + gapMs;
	const turn = Math.floor(elapsed / turnMs);
	// Past the slot of this turn: the next member prepares.
	const preparing = elapsed - turn * turnMs >= slotMs;
	const index = preparing ? turn + 1 : turn;
	const startsAt = input.partStartedAt + index * turnMs;
	const roundEnd = input.endsAt ?? input.partStartedAt + input.plannedMs;
	const isLate = index >= members - late;
	const over = index >= members || (isLate && Math.max(input.now, startsAt) >= roundEnd);
	if (over) return { ...nobody, index, openTalk: true };
	const slotEnd = startsAt + slotMs;
	const turnEnd = isLate ? Math.min(slotEnd, roundEnd) : slotEnd;

	return {
		speakerUid: input.memberUids[index],
		preparing,
		endsAt: preparing ? startsAt : turnEnd,
		index,
		slotMs,
		openTalk: false,
	};
}

/** `speakerAt` for a round part of the game clock: a stopped clock freezes the speaker. */
export function speakerFromClock(
	clock: GameClock,
	now: number,
	speakMs: number,
	memberUids: readonly string[],
	lateCount: number = 0,
	gapMs: number = 0,
): Speaker {
	const idle = clock.state === CLOCK_STATE.idle;

	return speakerAt({
		partStartedAt: clock.partStartedAt,
		now: idle ? clock.partStartedAt : effectiveNow(clock, now),
		plannedMs: clock.plannedMs,
		speakMs,
		gapMs,
		memberUids,
		lateCount,
		endsAt: clock.endsAt,
	});
}

/**
 * How many members at the end of the group were seated after the class entered this part.
 * Compared with the moment of entering, not with the clock's start, which moves when the
 * teacher stops the clock.
 */
export function lateCountOf(
	memberUids: readonly string[],
	seatedAt: Readonly<Record<string, number>> | undefined,
	enteredAt: number | undefined,
): number {
	if (!seatedAt || enteredAt === undefined) return 0;
	let late = 0;
	while (
		late < memberUids.length &&
		seatedAt[memberUids[memberUids.length - 1 - late]] > enteredAt
	) {
		late++;
	}

	return late;
}
