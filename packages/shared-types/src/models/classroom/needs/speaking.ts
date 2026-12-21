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
	memberUids: readonly string[];
}

export interface Speaker {
	/** null = nobody: everyone has spoken (open talk), or there is nobody to speak. */
	speakerUid: string | null;
	/** Server moment this speaker's slot ends; 0 when nobody speaks. */
	endsAt: number;
	index: number;
	/** Length of one slot. */
	slotMs: number;
	/** True once every member has had a slot. */
	openTalk: boolean;
}

/** Slot of one speaker: the speaking time, or less when the round is too short for the group. */
export function slotMsOf(plannedMs: number, speakMs: number, members: number): number {
	if (members <= 0) return Math.max(1, speakMs);

	return Math.max(1, Math.min(speakMs, Math.floor(plannedMs / members)));
}

/** Whose minute it is at `now`. Before the part starts the first member is next. */
export function speakerAt(input: SpeakerInput): Speaker {
	const members = input.memberUids.length;
	const slotMs = slotMsOf(input.plannedMs, input.speakMs, members);
	if (members === 0) return { speakerUid: null, endsAt: 0, index: 0, slotMs, openTalk: false };
	const elapsed = Math.max(0, input.now - input.partStartedAt);
	const index = Math.floor(elapsed / slotMs);
	if (index >= members) return { speakerUid: null, endsAt: 0, index, slotMs, openTalk: true };

	return {
		speakerUid: input.memberUids[index],
		endsAt: input.partStartedAt + (index + 1) * slotMs,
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
): Speaker {
	const idle = clock.state === CLOCK_STATE.idle;

	return speakerAt({
		partStartedAt: clock.partStartedAt,
		now: idle ? clock.partStartedAt : effectiveNow(clock, now),
		plannedMs: clock.plannedMs,
		speakMs,
		memberUids,
	});
}
