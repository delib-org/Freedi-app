import type { ClassGameSnapshot } from '../../classPlanModel';
import { buildNeedsPlan } from '../buildPlan';
import { clockForPart, runClock, stopClock, addMinute } from '../clock';
import { CLASS_GAME_KIND, NEEDS_PART, NEEDS_STEP_KEY } from '../gamePlan';
import {
	FLOOR,
	endTurn,
	gameTimeOf,
	groupPaceOf,
	paceAfterSeating,
	skipTurn,
	takeFloor,
} from '../pace';
import type { GroupPaceGame, PaceChange, PaceTable, TablePace } from '../pace';

const NOW = 1_800_000_000_000;
const sec = (n: number): number => n * 1000;

const plan = buildNeedsPlan({
	settings: { classGameKind: CLASS_GAME_KIND.needs, tableSize: 2, questionRounds: 2 },
	questions: [],
} as unknown as ClassGameSnapshot);

const stepOf = (key: string): number => plan.steps.findIndex((step) => step.key === key);
const partOf = (key: string, part: string): number =>
	plan.steps[stepOf(key)].parts.findIndex((one) => one.key === part);

const NEEDS = NEEDS_STEP_KEY.needs;
const ROUND = partOf(NEEDS, NEEDS_PART.round);
const WRITE = partOf(NEEDS, NEEDS_PART.write);

function gameAt(
	key: string,
	partIndex: number,
	change: Partial<GroupPaceGame> = {},
): GroupPaceGame {
	return {
		plan,
		stepIndex: stepOf(key),
		partIndex,
		clock: clockForPart(plan.steps[stepOf(key)].parts[partIndex], NOW),
		status: 'live',
		stepEnteredAt: NOW,
		...change,
	};
}

const table = (memberUids: string[], change: Partial<PaceTable> = {}): PaceTable => ({
	memberUids,
	...change,
});

/** The table after a press that must succeed. */
function after(change: PaceChange, before: PaceTable): PaceTable {
	if (!change.ok) throw new Error(change.reason);

	return change.pace ? { ...before, pace: change.pace } : before;
}

const round = gameAt(NEEDS, ROUND);
const press = (uid: string, now: number, partIndex = ROUND) => ({ uid, partIndex, now });

describe('a group of two', () => {
	const pair = table(['a', 'b']);
	const speaking = after(takeFloor(round, pair, press('a', NOW)), pair);

	it('starts with a free floor', () => {
		expect(groupPaceOf(round, pair, NOW)).toEqual({
			partIndex: ROUND,
			floor: FLOOR.free,
			speakerUid: null,
			turnEndsMs: 0,
			spokenUids: [],
		});
	});

	it('gives the floor to the first press for one slot', () => {
		expect(groupPaceOf(round, speaking, NOW + sec(1))).toMatchObject({
			floor: FLOOR.taken,
			speakerUid: 'a',
			turnEndsMs: NOW + sec(60),
		});
		expect(takeFloor(round, speaking, press('b', NOW + sec(1)))).toEqual({
			ok: false,
			reason: 'floor-taken',
		});
		expect(takeFloor(round, speaking, press('a', NOW + sec(1)))).toEqual({ ok: true, pace: null });
	});

	it('frees the floor when the time is over, with no write', () => {
		expect(groupPaceOf(round, speaking, NOW + sec(60))).toMatchObject({
			floor: FLOOR.free,
			speakerUid: null,
			spokenUids: ['a'],
		});
		expect(endTurn(round, speaking, press('a', NOW + sec(70)))).toEqual({ ok: true, pace: null });
		expect(takeFloor(round, speaking, press('a', NOW + sec(70)))).toEqual({
			ok: false,
			reason: 'not-now',
		});
	});

	it('goes to writing when both had a turn, and a second "finished" writes nothing', () => {
		const one = after(endTurn(round, speaking, press('a', NOW + sec(10))), speaking);
		expect(endTurn(round, one, press('a', NOW + sec(11)))).toEqual({ ok: true, pace: null });
		const two = after(takeFloor(round, one, press('b', NOW + sec(12))), one);
		const done = after(endTurn(round, two, press('b', NOW + sec(20))), two);
		expect(groupPaceOf(round, done, NOW + sec(20))).toMatchObject({
			partIndex: WRITE,
			floor: FLOOR.open,
		});
		expect(endTurn(round, done, press('b', NOW + sec(21)))).toEqual({ ok: true, pace: null });
		expect(takeFloor(round, done, press('a', NOW + sec(21)))).toEqual({
			ok: false,
			reason: 'not-now',
		});
	});

	it('goes to writing by the clock alone once the last turn is over', () => {
		const one = after(skipTurn(round, pair, press('b', NOW)), pair);
		const last = after(takeFloor(round, one, press('a', NOW)), one);
		expect(groupPaceOf(round, last, NOW + sec(60)).partIndex).toBe(WRITE);
	});

	it('is moved by the class, never left behind', () => {
		expect(groupPaceOf(gameAt(NEEDS, WRITE), speaking, NOW)).toMatchObject({
			partIndex: WRITE,
			floor: FLOOR.open,
			spokenUids: [],
		});
	});

	it('refuses an outsider, a paused game, and another part', () => {
		expect(takeFloor(round, pair, press('z', NOW))).toEqual({ ok: false, reason: 'not-now' });
		expect(takeFloor({ ...round, status: 'paused' }, pair, press('a', NOW))).toEqual({
			ok: false,
			reason: 'not-live',
		});
		expect(takeFloor(round, pair, press('a', NOW, WRITE))).toEqual({
			ok: false,
			reason: 'not-now',
		});
		expect(endTurn(round, pair, press('a', NOW))).toEqual({ ok: false, reason: 'not-now' });
	});

	it('has no floor while the class hears the explanation', () => {
		expect(groupPaceOf(gameAt(NEEDS, 0), pair, NOW)).toMatchObject({
			partIndex: 0,
			floor: FLOOR.open,
		});
	});
});

describe('groups of one and three', () => {
	it('sends a group of one straight to writing, once the class reaches the round', () => {
		const solo = table(['a']);
		expect(groupPaceOf(round, solo, NOW).partIndex).toBe(WRITE);
		expect(groupPaceOf(gameAt(NEEDS, 0), solo, NOW).partIndex).toBe(0);
	});

	it('gives three students shorter turns, so they share the round of a pair', () => {
		const three = table(['a', 'b', 'c']);
		const speaking = after(takeFloor(round, three, press('a', NOW)), three);
		const roundMs = sec(plan.steps[stepOf(NEEDS)].parts[ROUND].seconds);
		expect(groupPaceOf(round, speaking, NOW).turnEndsMs).toBe(NOW + Math.floor(roundMs / 3));
	});

	it('lets a member skip while another speaks, without moving the turn', () => {
		const three = table(['a', 'b', 'c']);
		const speaking = after(takeFloor(round, three, press('a', NOW)), three);
		const skipped = after(skipTurn(round, speaking, press('b', NOW + sec(5))), speaking);
		expect(groupPaceOf(round, skipped, NOW + sec(5))).toMatchObject({
			speakerUid: 'a',
			turnEndsMs: groupPaceOf(round, speaking, NOW).turnEndsMs,
			spokenUids: ['b'],
		});
		expect(skipTurn(round, skipped, press('b', NOW + sec(6)))).toEqual({ ok: true, pace: null });
	});

	it('goes on when everyone skipped', () => {
		let group = table(['a', 'b', 'c']);
		for (const uid of ['a', 'b', 'c'])
			group = after(skipTurn(round, group, press(uid, NOW)), group);
		expect(groupPaceOf(round, group, NOW)).toMatchObject({ partIndex: WRITE, floor: FLOOR.open });
	});
});

describe('the clock', () => {
	const pair = table(['a', 'b']);
	const speaking = after(takeFloor(round, pair, press('a', NOW)), pair);

	it('freezes the turn while stopped and resumes it where it stood', () => {
		const stopped = { ...round, clock: stopClock(round.clock, NOW + sec(20)) };
		expect(groupPaceOf(stopped, speaking, NOW + sec(500)).speakerUid).toBe('a');

		const running = {
			...round,
			clock: runClock(stopped.clock, NOW + sec(520)),
			stoppedMs: sec(500),
		};
		expect(gameTimeOf(running, NOW + sec(520))).toBe(NOW + sec(20));
		expect(groupPaceOf(running, speaking, NOW + sec(559)).speakerUid).toBe('a');
		expect(groupPaceOf(running, speaking, NOW + sec(559)).turnEndsMs).toBe(NOW + sec(560));
		expect(groupPaceOf(running, speaking, NOW + sec(560)).speakerUid).toBeNull();
	});

	it('keeps the running turn its length after plus one minute', () => {
		const longer = { ...round, clock: addMinute(round.clock) };
		expect(groupPaceOf(longer, speaking, NOW).turnEndsMs).toBe(NOW + sec(60));
	});

	it('voids the turns of another visit of the step', () => {
		const again = gameAt(NEEDS, ROUND, { stepEnteredAt: NOW + sec(100) });
		expect(groupPaceOf(again, speaking, NOW + sec(10))).toMatchObject({
			floor: FLOOR.free,
			spokenUids: [],
		});
	});
});

describe('members who come and go', () => {
	const pair = table(['a', 'b']);
	const speaking = after(takeFloor(round, pair, press('a', NOW)), pair);

	it('lets a late student speak without shortening the turns', () => {
		const late = table(['a', 'b', 'c'], {
			pace: speaking.pace,
			seatedAt: { c: NOW + sec(5) },
		});
		expect(groupPaceOf(round, late, NOW + sec(6)).turnEndsMs).toBe(NOW + sec(60));
		expect(takeFloor(round, late, press('c', NOW + sec(61))).ok).toBe(true);
	});

	it('never pulls a group back from writing', () => {
		let done = pair;
		for (const uid of ['a', 'b']) done = after(skipTurn(round, done, press(uid, NOW)), done);
		const pace = paceAfterSeating(round, done, 'c', NOW) as TablePace;
		expect(groupPaceOf(round, table(['a', 'b', 'c'], { pace }), NOW).partIndex).toBe(WRITE);
		expect(paceAfterSeating(round, speaking, 'c', NOW)).toBeNull();
	});

	it('frees the floor when the speaker is removed, and forgets who left', () => {
		const three = table(['a', 'b', 'c']);
		const speakingThree = after(takeFloor(round, three, press('a', NOW)), three);
		const left = table(['b', 'c'], { pace: speakingThree.pace });
		expect(groupPaceOf(round, left, NOW)).toMatchObject({
			floor: FLOOR.free,
			speakerUid: null,
			spokenUids: [],
		});
	});
});

describe('question rounds', () => {
	const GUIDING = NEEDS_STEP_KEY.guiding;
	const guiding = { questions: [{ key: 'q1', text: 'one' }], allowOwn: true, visit: 1 };
	const at = (partIndex: number) => gameAt(GUIDING, partIndex, { guiding });
	const chose = (rounds: number) => ({
		visit: 1,
		rounds: Object.fromEntries(Array.from({ length: rounds }, (_, n) => [n, { key: 'q1' }])),
	});

	it('starts the round of a group as soon as it chose', () => {
		expect(groupPaceOf(at(0), table(['a', 'b']), NOW)).toMatchObject({
			partIndex: 0,
			floor: FLOOR.open,
		});
		expect(groupPaceOf(at(0), table(['a', 'b'], { guiding: chose(1) }), NOW)).toMatchObject({
			partIndex: 1,
			floor: FLOOR.free,
		});
	});

	it('runs ahead through ask and round pairs, then talks openly', () => {
		let group = table(['a', 'b'], { guiding: chose(1) });
		for (const uid of ['a', 'b']) {
			group = after(skipTurn(at(0), group, { uid, partIndex: 1, now: NOW }), group);
		}
		expect(groupPaceOf(at(0), group, NOW).partIndex).toBe(2);

		group = { ...group, guiding: chose(2) };
		expect(groupPaceOf(at(0), group, NOW)).toMatchObject({
			partIndex: 3,
			floor: FLOOR.free,
			spokenUids: [],
		});
		for (const uid of ['a', 'b']) {
			group = after(skipTurn(at(0), group, { uid, partIndex: 3, now: NOW }), group);
		}
		expect(groupPaceOf(at(0), group, NOW)).toEqual({
			partIndex: 3,
			floor: FLOOR.open,
			speakerUid: null,
			turnEndsMs: 0,
			spokenUids: ['a', 'b'],
		});
		// Open talk is still the round: a newcomer may take the floor.
		expect(paceAfterSeating(at(0), group, 'c', NOW)).toBeNull();
	});

	it('gives a group of one a turn with the buttons', () => {
		const solo = table(['a'], { guiding: chose(1) });
		expect(groupPaceOf(at(1), solo, NOW)).toMatchObject({ partIndex: 1, floor: FLOOR.free });
	});

	it('follows the class when it is further on', () => {
		const group = table(['a', 'b'], { guiding: chose(1) });
		expect(groupPaceOf(at(2), group, NOW).partIndex).toBe(2);
	});
});
