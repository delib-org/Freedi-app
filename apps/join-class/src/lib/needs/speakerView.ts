import { CLOCK_STATE, effectiveNow, lateCountOf, speakerFromClock } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';

/**
 * Pure: a speaking round as one phone draws it. Whose minute it is follows from the clock and
 * the order of the group alone, so every phone and the teacher read the same without a write.
 */

const MS_PER_SECOND = 1000;

/** `solo`: a group of one has nobody to speak to. `open`: everyone had their time. */
export type RoundMode = 'mine' | 'other' | 'open' | 'solo';

/** `after`: a latecomer whose time does not fit into the round. */
export type TurnState = 'done' | 'now' | 'next' | 'after';

export interface Turn {
	uid: string;
	state: TurnState;
	/** Whole seconds until this member's time starts; 0 unless `next`. */
	inSeconds: number;
}

export interface RoundView {
	mode: RoundMode;
	speakerUid: string | null;
	/** The speaker's turn starts in `seconds`; `mode` already says whose it is. */
	preparing: boolean;
	/** Whole seconds the speaker still has, or has to prepare. */
	seconds: number;
	/** Share of that time that is left, 0..1. */
	share: number;
	/** What each member gets, in whole seconds. */
	eachSeconds: number;
	turns: Turn[];
}

type RoundGame = Pick<ClassNeedsGame, 'clock' | 'plan' | 'enteredAt'>;
type RoundTable = Pick<ClassTable, 'memberUids' | 'seatedAt'>;

const secondsOf = (ms: number): number => Math.max(0, Math.ceil(ms / MS_PER_SECOND));

function modeOf(speakerUid: string | null, members: number, myUid: string | undefined): RoundMode {
	if (members <= 1) return 'solo';
	if (speakerUid === null) return 'open';

	return speakerUid === myUid ? 'mine' : 'other';
}

export function roundView(
	{ clock, plan, enteredAt }: RoundGame,
	{ memberUids, seatedAt }: RoundTable,
	now: number,
	myUid?: string,
): RoundView {
	const speakMs = plan.rules.speakSeconds * MS_PER_SECOND;
	const gapMs = (plan.rules.turnGapSeconds ?? 0) * MS_PER_SECOND;
	const late = lateCountOf(memberUids, seatedAt, enteredAt);
	const speaker = speakerFromClock(clock, now, speakMs, memberUids, late, gapMs);
	const at = clock.state === CLOCK_STATE.idle ? clock.partStartedAt : effectiveNow(clock, now);
	const startOf = (index: number): number => clock.partStartedAt + index * (speaker.slotMs + gapMs);
	const turnOf = (uid: string, index: number): Turn => {
		if (uid === speaker.speakerUid && !speaker.preparing)
			return { uid, state: 'now', inSeconds: 0 };
		if (index < speaker.index) return { uid, state: 'done', inSeconds: 0 };
		const fits = index < memberUids.length - late || startOf(index) < clock.endsAt;

		return fits && !speaker.openTalk
			? { uid, state: 'next', inSeconds: secondsOf(startOf(index) - at) }
			: { uid, state: 'after', inSeconds: 0 };
	};
	const leftMs = speaker.speakerUid === null ? 0 : speaker.endsAt - at;

	return {
		mode: modeOf(speaker.speakerUid, memberUids.length, myUid),
		speakerUid: speaker.speakerUid,
		preparing: speaker.preparing,
		seconds: secondsOf(leftMs),
		share: Math.min(1, Math.max(0, leftMs / (speaker.preparing ? gapMs : speaker.slotMs))),
		eachSeconds: Math.floor(speaker.slotMs / MS_PER_SECOND),
		turns: memberUids.map(turnOf),
	};
}

/** Changes exactly when the round would be drawn differently. */
export function roundReading({ mode, speakerUid, preparing, seconds }: RoundView): string {
	return `${mode}:${speakerUid ?? ''}:${preparing ? 'soon' : 'now'}:${seconds}`;
}
