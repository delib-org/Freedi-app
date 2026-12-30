import { InferOutput, array, number, object, optional, string } from 'valibot';
import type { ClassTable } from '../classroomModel';
import { effectiveNow } from './clock';
import { NEEDS_PART } from './gamePlan';
import { choicesOf, guidingRoundOf } from './guiding';
import { NEEDS_GAME_STATUS } from './needsGameModel';
import type { ClassNeedsGame } from './needsGameModel';
import { NEEDS_REFUSAL } from './needsCallables';
import type { NeedsRefusal } from './needsCallables';
import { lateCountOf, slotMsOf } from './speaking';

/**
 * Needs game, `rules.ownPace`: a student takes the turn by a press, and each group goes at its own
 * pace inside the class's step. One stored fact per group, `ClassTable.pace`; the rest is derived
 * here, by the server and by every phone alike, so a turn whose time is over needs no write.
 * Older games keep the turns by the clock (speaking.ts).
 */

export const TablePaceSchema = object({
	/** The game's `stepEnteredAt` these turns belong to: another visit of the step voids them. */
	visit: number(),
	/** The round part the turns are of. */
	partIndex: number(),
	/** Who had a turn or gave it up. */
	spokenUids: array(string()),
	speakerUid: optional(string()),
	/** Game time (`gameTimeOf`) at which the speaker's turn started. */
	fromMs: number(),
	/**
	 * Length of that turn, fixed when it was taken: a member who leaves or joins later neither
	 * revives a turn that ran out nor cuts a running one.
	 */
	turnMs: optional(number()),
});
export type TablePace = InferOutput<typeof TablePaceSchema>;

/** The floor of a group. Plain strings. `open`: no turns now (not a round, or everyone had one). */
export const FLOOR = { free: 'free', taken: 'taken', open: 'open' } as const;
export type Floor = (typeof FLOOR)[keyof typeof FLOOR];

/** A floor free for this long: the phones ask who wants to start. */
export const WHO_STARTS_MS = 15_000;

export interface GroupPace {
	/** The part of the class's step this group is at: the class's part, or a later one. */
	partIndex: number;
	floor: Floor;
	speakerUid: string | null;
	/** Server moment the turn ends, to read against `effectiveNow`; 0 when nobody speaks. */
	turnEndsMs: number;
	/** Members who had their turn in this part, in the order they had it. */
	spokenUids: string[];
}

export type PaceGame = Pick<
	ClassNeedsGame,
	'plan' | 'stepIndex' | 'partIndex' | 'clock' | 'status' | 'stepEnteredAt' | 'stoppedMs'
>;
export type PaceTable = Pick<ClassTable, 'memberUids' | 'pace' | 'guiding' | 'seatedAt'>;
/** `guiding` of the game says which visit of the question step a group's choice belongs to. */
export type GroupPaceGame = PaceGame & Pick<ClassNeedsGame, 'guiding'>;

const MS_PER_SECOND = 1000;

/** Time on the game's own clock: runs across parts and stands while the clock is stopped. */
export function gameTimeOf(game: Pick<PaceGame, 'clock' | 'stoppedMs'>, now: number): number {
	return effectiveNow(game.clock, now) - (game.stoppedMs ?? 0);
}

const visitOf = (game: Pick<PaceGame, 'stepEnteredAt'>): number => game.stepEnteredAt ?? 0;

const currentPace = (game: PaceGame, table: PaceTable): TablePace | undefined =>
	table.pace && table.pace.visit === visitOf(game) ? table.pace : undefined;

/** Length of one turn in the round at `partIndex`; a latecomer does not shorten the turns. */
export function turnMsOf(game: PaceGame, table: PaceTable, partIndex: number): number {
	const part = game.plan.steps[game.stepIndex]?.parts[partIndex];
	const members = table.memberUids.length;
	const late = lateCountOf(table.memberUids, table.seatedAt, game.stepEnteredAt);

	return slotMsOf(
		(part?.seconds ?? 0) * MS_PER_SECOND,
		game.plan.rules.speakSeconds * MS_PER_SECOND,
		members - Math.min(late, Math.max(0, members - 1)),
	);
}

interface Turns {
	spokenUids: string[];
	speakerUid: string | null;
	/** Game time the running turn ends; 0 when nobody speaks. */
	endsAt: number;
}

/** The stored turns as they stand now: a speaker whose time is over has spoken. */
function turnsOf(game: PaceGame, table: PaceTable, pace: TablePace, now: number): Turns {
	const isMember = (uid: string): boolean => table.memberUids.includes(uid);
	const spokenUids = pace.spokenUids.filter(isMember);
	const speaker = pace.speakerUid && isMember(pace.speakerUid) ? pace.speakerUid : null;
	if (!speaker) return { spokenUids, speakerUid: null, endsAt: 0 };
	const endsAt = pace.fromMs + (pace.turnMs ?? turnMsOf(game, table, pace.partIndex));
	if (gameTimeOf(game, now) < endsAt) return { spokenUids, speakerUid: speaker, endsAt };

	return { spokenUids: withUid(spokenUids, speaker), speakerUid: null, endsAt: 0 };
}

const withUid = (uids: string[], uid: string): string[] =>
	uids.includes(uid) ? uids : [...uids, uid];

const allSpoke = ({ memberUids }: PaceTable, spokenUids: readonly string[]): boolean =>
	memberUids.length > 0 && memberUids.every((uid) => spokenUids.includes(uid));

/** The part the group reached by itself. Never leaves the step. */
function ownPartOf(game: PaceGame, table: PaceTable, now: number): number {
	const parts = game.plan.steps[game.stepIndex]?.parts ?? [];
	const pace = currentPace(game, table);
	if (!pace) return game.partIndex;
	const done = allSpoke(table, turnsOf(game, table, pace, now).spokenUids);

	return Math.min(done ? pace.partIndex + 1 : pace.partIndex, Math.max(0, parts.length - 1));
}

function positionOf(game: GroupPaceGame, table: PaceTable, now: number): number {
	const step = game.plan.steps[game.stepIndex];
	const parts = step?.parts ?? [];
	let partIndex = Math.max(game.partIndex, ownPartOf(game, table, now));
	const next = parts[partIndex + 1];
	const round = guidingRoundOf({ ...game, partIndex });
	if (round?.choosing) {
		// Choosing a question starts the group's round at once.
		const choice = choicesOf(game, table)[round.round];
		if (next && (choice?.key !== undefined || choice?.own !== undefined)) partIndex++;
	} else if (!round && parts[partIndex]?.key === NEEDS_PART.round && next) {
		// A group of one has no round, except in the question rounds.
		if (table.memberUids.length === 1) partIndex++;
	}

	return partIndex;
}

/** Where a group is in the class's step, and who has its floor. `now` is server time. */
export function groupPaceOf(game: GroupPaceGame, table: PaceTable, now: number): GroupPace {
	const partIndex = positionOf(game, table, now);
	const isRound = game.plan.steps[game.stepIndex]?.parts[partIndex]?.key === NEEDS_PART.round;
	const pace = currentPace(game, table);
	const turns =
		pace && pace.partIndex === partIndex
			? turnsOf(game, table, pace, now)
			: { spokenUids: [], speakerUid: null, endsAt: 0 };
	const { spokenUids, speakerUid, endsAt } = turns;
	const isOpen = !isRound || table.memberUids.length === 0 || allSpoke(table, spokenUids);
	if (isOpen) {
		return { partIndex, floor: FLOOR.open, speakerUid: null, turnEndsMs: 0, spokenUids };
	}

	return {
		partIndex,
		floor: speakerUid ? FLOOR.taken : FLOOR.free,
		speakerUid,
		turnEndsMs: speakerUid ? endsAt + (game.stoppedMs ?? 0) : 0,
		spokenUids,
	};
}

/**
 * The game as one group sees it: at the part the group is at. Older games: the game itself.
 * What asks "which part is it" for a group's own work reads this.
 */
export function groupGameOf<G extends GroupPaceGame>(game: G, table: PaceTable, now: number): G {
	if (!game.plan.rules.ownPace) return game;
	const { partIndex } = groupPaceOf(game, table, now);

	return partIndex === game.partIndex ? game : { ...game, partIndex };
}

/** The outcome of a press. `pace: null` = nothing to write (already so). */
export type PaceChange = { ok: true; pace: TablePace | null } | { ok: false; reason: NeedsRefusal };

/** A press on the floor: who, the part the phone saw, and the server's time. */
export interface FloorPressAt {
	uid: string;
	partIndex: number;
	now: number;
}

const refused = (reason: NeedsRefusal): PaceChange => ({ ok: false, reason });
const UNCHANGED: PaceChange = { ok: true, pace: null };

function paceWith(
	game: PaceGame,
	{ partIndex, now }: FloorPressAt,
	spokenUids: string[],
	speakerUid: string | null,
	turn: Pick<TablePace, 'fromMs' | 'turnMs'> = { fromMs: gameTimeOf(game, now) },
): PaceChange {
	return {
		ok: true,
		pace: {
			visit: visitOf(game),
			partIndex,
			spokenUids,
			...(speakerUid ? { speakerUid } : {}),
			...turn,
		},
	};
}

/** Why this member may not press now, before looking at the floor. */
function pressRefusal(game: PaceGame, table: PaceTable, uid: string): NeedsRefusal | null {
	if (game.status !== NEEDS_GAME_STATUS.live) return NEEDS_REFUSAL.notLive;

	return table.memberUids.includes(uid) ? null : NEEDS_REFUSAL.notNow;
}

/** Did this member already have their turn in the part the press is about, also one since left behind? */
function hadTurn(game: PaceGame, table: PaceTable, { uid, partIndex, now }: FloorPressAt): boolean {
	const pace = currentPace(game, table);
	if (!pace || pace.partIndex !== partIndex) return false;

	return turnsOf(game, table, pace, now).spokenUids.includes(uid);
}

/** "I want to speak". The first press takes the floor. */
export function takeFloor(game: GroupPaceGame, table: PaceTable, press: FloorPressAt): PaceChange {
	const refusal = pressRefusal(game, table, press.uid);
	if (refusal) return refused(refusal);
	const group = groupPaceOf(game, table, press.now);
	if (group.partIndex !== press.partIndex || group.floor === FLOOR.open) {
		return refused(NEEDS_REFUSAL.notNow);
	}
	if (group.speakerUid === press.uid) return UNCHANGED;
	if (group.speakerUid) return refused(NEEDS_REFUSAL.floorTaken);
	if (group.spokenUids.includes(press.uid)) return refused(NEEDS_REFUSAL.notNow);

	return paceWith(game, press, group.spokenUids, press.uid, {
		fromMs: gameTimeOf(game, press.now),
		turnMs: turnMsOf(game, table, group.partIndex),
	});
}

/** "I have finished". A second press, or one after the time ended, writes nothing. */
export function endTurn(game: GroupPaceGame, table: PaceTable, press: FloorPressAt): PaceChange {
	const refusal = pressRefusal(game, table, press.uid);
	if (refusal) return refused(refusal);
	if (hadTurn(game, table, press)) return UNCHANGED;
	const group = groupPaceOf(game, table, press.now);
	if (group.partIndex !== press.partIndex || group.speakerUid !== press.uid) {
		return refused(NEEDS_REFUSAL.notNow);
	}

	return paceWith(game, press, [...group.spokenUids, press.uid], null);
}

/** "I'll skip this time": counts as a turn. Another member's running turn goes on. */
export function skipTurn(game: GroupPaceGame, table: PaceTable, press: FloorPressAt): PaceChange {
	const refusal = pressRefusal(game, table, press.uid);
	if (refusal) return refused(refusal);
	if (hadTurn(game, table, press)) return UNCHANGED;
	const group = groupPaceOf(game, table, press.now);
	if (group.partIndex !== press.partIndex || group.floor === FLOOR.open) {
		return refused(NEEDS_REFUSAL.notNow);
	}
	const spokenUids = [...group.spokenUids, press.uid];
	const speaker = group.speakerUid === press.uid ? null : group.speakerUid;

	const running = speaker && table.pace ? table.pace : undefined;

	return paceWith(
		game,
		press,
		spokenUids,
		speaker,
		running && { fromMs: running.fromMs, turnMs: running.turnMs },
	);
}

/**
 * For the write that seats a student (`table` as it was before): a group that is ahead of the
 * class, for whatever reason, is not pulled back, so the newcomer counts as having spoken.
 * Null = leave `pace`.
 */
export function paceAfterSeating(
	game: GroupPaceGame,
	table: PaceTable,
	uid: string,
	now: number,
): TablePace | null {
	if (!game.plan.rules.ownPace) return null;
	const { partIndex } = groupPaceOf(game, table, now);
	const memberUids = [...table.memberUids, uid];
	const seated = { ...table, memberUids, seatedAt: { ...table.seatedAt, [uid]: now } };
	if (groupPaceOf(game, seated, now).partIndex >= partIndex) return null;

	// Everyone had the turns of the part before: that is what holds the group where it is.
	return {
		visit: visitOf(game),
		partIndex: partIndex - 1,
		spokenUids: memberUids,
		fromMs: gameTimeOf(game, now),
	};
}
