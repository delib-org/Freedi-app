import {
	FLOOR,
	addMinute,
	buildPlan,
	endTurn,
	gameTimeOf,
	groupGameOf,
	groupPaceOf,
	paceAfterSeating,
	runClock,
	skipTurn,
	startClock,
	stopClock,
	takeFloor,
} from '../models/classroom/needs';
import type { GroupPaceGame, PaceTable, TablePace } from '../models/classroom/needs';

const T0 = 1_800_000_000_000;

const PLAN = buildPlan({
	questions: [{ key: 'q', text: 'What?', order: 0, classRole: 'challenge' }],
	paragraphs: [],
	introVideos: [],
	settings: { classGameKind: 'needs' },
	sideNames: { a: 'A', b: 'B' },
	sideClaims: { a: 'A', b: 'B' },
})!;

const stepIndex = PLAN.steps.findIndex(({ key }) => key === 'needs');
const parts = PLAN.steps[stepIndex].parts;
const ROUND = parts.findIndex(({ key }) => key === 'round');
const WRITE = ROUND + 1;
const SLOT = PLAN.rules.speakSeconds * 1000;

/** The class in the needs round, entered at T0. */
function inRound(change: Partial<GroupPaceGame> = {}): GroupPaceGame {
	return {
		plan: PLAN,
		stepIndex,
		partIndex: ROUND,
		clock: startClock(parts[ROUND].seconds * 1000, T0),
		status: 'live',
		stepEnteredAt: T0,
		...change,
	};
}

const groupOf = (...memberUids: string[]): PaceTable => ({ memberUids });

type Press = typeof takeFloor;

/** The table after a press the server accepted. */
function pressed(
	press: Press,
	game: GroupPaceGame,
	table: PaceTable,
	uid: string,
	now: number,
): PaceTable {
	const change = press(game, table, { uid, partIndex: ROUND, now });
	if (!change.ok) throw new Error(`refused: ${change.reason}`);

	return change.pace ? { ...table, pace: change.pace } : table;
}

describe('a floor nobody was given', () => {
	it('is free until a member presses, and the clock hands out no turns', () => {
		const later = groupPaceOf(inRound(), groupOf('a', 'b'), T0 + 100_000);
		expect(later).toMatchObject({ floor: FLOOR.free, speakerUid: null, spokenUids: [] });
	});

	it('goes to the first of two who press', () => {
		const game = inRound();
		const taken = pressed(takeFloor, game, groupOf('a', 'b'), 'a', T0 + 1_000);
		expect(takeFloor(game, taken, { uid: 'b', partIndex: ROUND, now: T0 + 1_000 })).toEqual({
			ok: false,
			reason: 'floor-taken',
		});
		expect(groupPaceOf(game, taken, T0 + 2_000)).toMatchObject({
			floor: FLOOR.taken,
			speakerUid: 'a',
			turnEndsMs: T0 + 1_000 + SLOT,
		});
	});

	it('is free again when the time is over, with no write', () => {
		const taken = pressed(takeFloor, inRound(), groupOf('a', 'b'), 'a', T0);
		expect(groupPaceOf(inRound(), taken, T0 + SLOT)).toMatchObject({
			floor: FLOOR.free,
			spokenUids: ['a'],
		});
		// "I have finished" after the end writes nothing.
		expect(endTurn(inRound(), taken, { uid: 'a', partIndex: ROUND, now: T0 + SLOT })).toEqual({
			ok: true,
			pace: null,
		});
	});

	it('does not go twice to one member', () => {
		let table = pressed(takeFloor, inRound(), groupOf('a', 'b'), 'a', T0);
		table = pressed(endTurn, inRound(), table, 'a', T0 + 5_000);
		expect(takeFloor(inRound(), table, { uid: 'a', partIndex: ROUND, now: T0 + 6_000 })).toEqual({
			ok: false,
			reason: 'not-now',
		});
	});

	it('refuses a stranger and a game that is not live', () => {
		const press = { uid: 'x', partIndex: ROUND, now: T0 };
		expect(takeFloor(inRound(), groupOf('a', 'b'), press)).toMatchObject({ ok: false });
		expect(
			takeFloor(inRound({ status: 'paused' }), groupOf('a', 'b'), { ...press, uid: 'a' }),
		).toEqual({ ok: false, reason: 'not-live' });
	});
});

describe('a group that all had their turn', () => {
	it('writes before the class does', () => {
		let table = pressed(takeFloor, inRound(), groupOf('a', 'b', 'c'), 'b', T0);
		table = pressed(endTurn, inRound(), table, 'b', T0 + 5_000);
		table = pressed(skipTurn, inRound(), table, 'a', T0 + 6_000);
		expect(groupPaceOf(inRound(), table, T0 + 6_000).partIndex).toBe(ROUND);
		table = pressed(takeFloor, inRound(), table, 'c', T0 + 7_000);
		table = pressed(endTurn, inRound(), table, 'c', T0 + 8_000);
		expect(groupPaceOf(inRound(), table, T0 + 8_000)).toMatchObject({
			partIndex: WRITE,
			floor: FLOOR.open,
			spokenUids: [],
		});
		expect(groupGameOf(inRound(), table, T0 + 8_000).partIndex).toBe(WRITE);
	});

	it('goes on when the last turn simply runs out', () => {
		let table = pressed(skipTurn, inRound(), groupOf('a', 'b'), 'a', T0);
		table = pressed(takeFloor, inRound(), table, 'b', T0 + 1_000);
		expect(groupPaceOf(inRound(), table, T0 + 1_000 + SLOT).partIndex).toBe(WRITE);
	});

	it('lets another member skip while one speaks, and the turn goes on', () => {
		let table = pressed(takeFloor, inRound(), groupOf('a', 'b', 'c'), 'a', T0);
		table = pressed(skipTurn, inRound(), table, 'b', T0 + 5_000);
		expect(groupPaceOf(inRound(), table, T0 + 6_000)).toMatchObject({
			speakerUid: 'a',
			turnEndsMs: T0 + SLOT,
			spokenUids: ['b'],
		});
	});

	it('is in the class part again after another visit of the step', () => {
		let table = pressed(skipTurn, inRound(), groupOf('a', 'b'), 'a', T0);
		table = pressed(skipTurn, inRound(), table, 'b', T0);
		const again = inRound({ stepEnteredAt: T0 + 60_000 });
		expect(groupPaceOf(again, table, T0 + 60_000)).toMatchObject({
			partIndex: ROUND,
			spokenUids: [],
		});
	});

	it('is never left behind by the class', () => {
		const table = pressed(takeFloor, inRound(), groupOf('a', 'b'), 'a', T0);
		expect(groupPaceOf(inRound({ partIndex: WRITE }), table, T0).partIndex).toBe(WRITE);
	});

	it('is only one for a group of one, which is writing at once', () => {
		expect(groupPaceOf(inRound(), groupOf('a'), T0)).toMatchObject({
			partIndex: WRITE,
			floor: FLOOR.open,
		});
	});
});

describe('game time', () => {
	const table = () => pressed(takeFloor, inRound(), groupOf('a', 'b'), 'a', T0);

	it('stands with a stopped clock and goes on where it stopped', () => {
		const stopped = stopClock(inRound().clock, T0 + 10_000);
		const held = inRound({ clock: stopped });
		expect(gameTimeOf(held, T0 + 500_000)).toBe(T0 + 10_000);
		expect(groupPaceOf(held, table(), T0 + 500_000).speakerUid).toBe('a');
		const again = inRound({ clock: runClock(stopped, T0 + 500_000), stoppedMs: 490_000 });
		expect(groupPaceOf(again, table(), T0 + 500_000)).toMatchObject({
			speakerUid: 'a',
			turnEndsMs: T0 + SLOT + 490_000,
		});
		expect(groupPaceOf(again, table(), T0 + SLOT + 490_000).speakerUid).toBeNull();
	});

	it('keeps the running turn its length when the class gets one more minute', () => {
		const longer = inRound({ clock: addMinute(inRound().clock) });
		expect(groupPaceOf(longer, table(), T0 + 1_000).turnEndsMs).toBe(T0 + SLOT);
	});
});

describe('a late student', () => {
	const done = (): PaceTable => {
		const table = pressed(skipTurn, inRound(), groupOf('a', 'b'), 'a', T0);

		return pressed(skipTurn, inRound(), table, 'b', T0);
	};
	const seated = (table: PaceTable, pace: TablePace | null): PaceTable => ({
		memberUids: [...table.memberUids, 'c'],
		seatedAt: { c: T0 + 1_000 },
		pace: pace ?? table.pace,
	});

	it('does not pull a group back from writing', () => {
		const table = done();
		const after = seated(table, paceAfterSeating(inRound(), table, 'c', T0 + 1_000));
		expect(groupPaceOf(inRound(), after, T0 + 1_000).partIndex).toBe(WRITE);
	});

	it('nor a group of one that writes alone', () => {
		const table = groupOf('a');
		const pace = paceAfterSeating(inRound(), table, 'c', T0 + 1_000);
		expect(groupPaceOf(inRound(), seated(table, pace), T0 + 1_000).partIndex).toBe(WRITE);
	});

	it('may take the floor while the round still lasts', () => {
		const table = pressed(skipTurn, inRound(), groupOf('a', 'b'), 'a', T0);
		expect(paceAfterSeating(inRound(), table, 'c', T0 + 1_000)).toBeNull();
		const after = seated(table, null);
		expect(
			takeFloor(inRound(), after, { uid: 'c', partIndex: ROUND, now: T0 + 1_000 }),
		).toMatchObject({ ok: true });
	});
});
