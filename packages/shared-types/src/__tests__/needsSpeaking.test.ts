import {
	addMinute,
	runClock,
	slotMsOf,
	speakerAt,
	speakerFromClock,
	startClock,
	stopClock,
	lateCountOf,
} from '../models/classroom/needs';

const START = 5_000_000;
const MIN = 60_000;
const three = ['u1', 'u2', 'u3'];

describe('needs speaking', () => {
	const at = (now: number, members: readonly string[] = three, planned = 3 * MIN, speak = MIN) =>
		speakerAt({
			partStartedAt: START,
			now,
			plannedMs: planned,
			speakMs: speak,
			memberUids: members,
		});

	it('gives a group of three a full minute each in a 180 s round', () => {
		expect(at(START)).toMatchObject({
			speakerUid: 'u1',
			endsAt: START + MIN,
			index: 0,
			slotMs: MIN,
		});
		expect(at(START + MIN - 1).speakerUid).toBe('u1');
		expect(at(START + MIN)).toMatchObject({ speakerUid: 'u2', endsAt: START + 2 * MIN });
		expect(at(START + 2 * MIN + 5)).toMatchObject({ speakerUid: 'u3', endsAt: START + 3 * MIN });
	});

	it('hands over to open talk when everyone has spoken', () => {
		expect(at(START + 3 * MIN)).toMatchObject({
			speakerUid: null,
			openTalk: true,
			endsAt: 0,
			index: 3,
		});
		expect(at(START + 99 * MIN).openTalk).toBe(true);
	});

	it('before the part starts the first member is next', () => {
		expect(at(START - 5_000).speakerUid).toBe('u1');
	});

	it('a group of four in 180 s gets 45 s each', () => {
		const four = ['a', 'b', 'c', 'd'];
		expect(slotMsOf(3 * MIN, MIN, 4)).toBe(45_000);
		expect(at(START + 45_000, four).speakerUid).toBe('b');
		expect(at(START + 179_999, four).speakerUid).toBe('d');
	});

	it('a group of two gets a minute each and the rest is open talk', () => {
		const two = ['a', 'b'];
		expect(at(START + MIN, two).speakerUid).toBe('b');
		expect(at(START + 2 * MIN, two).openTalk).toBe(true);
	});

	it('a group of one speaks one slot, then talks', () => {
		expect(at(START, ['solo']).speakerUid).toBe('solo');
		expect(at(START + MIN, ['solo']).openTalk).toBe(true);
	});

	it('no members: nobody speaks and it is not open talk', () => {
		expect(at(START, [])).toMatchObject({ speakerUid: null, openTalk: false });
		expect(slotMsOf(MIN, MIN, 0)).toBe(MIN);
	});

	it('a latecomer appended at the end speaks last', () => {
		const four = [...three, 'late'];
		expect(at(START + 2 * MIN - 1, three).speakerUid).toBe('u2');
		expect(at(START + 3 * MIN - 1, [...three, 'late'], 4 * MIN).speakerUid).toBe('u3');
		expect(at(START + 3 * MIN, four, 4 * MIN).speakerUid).toBe('late');
	});

	describe('a latecomer appended mid-round (lateCount)', () => {
		const four = [...three, 'late'];
		const late = (now: number, endsAt?: number, lateCount = 1) =>
			speakerAt({
				partStartedAt: START,
				now,
				plannedMs: 3 * MIN,
				speakMs: MIN,
				memberUids: four,
				lateCount,
				endsAt,
			});

		it('does not move the current speaker or the slot end, at 50 s and at 100 s', () => {
			for (const t of [50_000, 100_000]) {
				const before = at(START + t);
				const after = late(START + t);
				expect(after.speakerUid).toBe(before.speakerUid);
				expect(after.endsAt).toBe(before.endsAt);
				expect(after.slotMs).toBe(MIN);
			}
		});

		it('with no added time the latecomer gets open talk, not a slot', () => {
			expect(late(START + 3 * MIN).openTalk).toBe(true);
		});

		it('with an added minute the latecomer speaks after the others, same slot', () => {
			const end = START + 4 * MIN;
			expect(late(START + 3 * MIN, end)).toMatchObject({
				speakerUid: 'late',
				endsAt: end,
				slotMs: MIN,
			});
			expect(late(START + 4 * MIN, end).openTalk).toBe(true);
		});

		it('a slot cut short by the end of the round ends there', () => {
			const end = START + 3 * MIN + 20_000;
			expect(late(START + 3 * MIN, end).endsAt).toBe(end);
		});

		it('handles a count at or above the group, or below zero, safely', () => {
			expect(late(START, undefined, 4).speakerUid).toBe('u1');
			expect(late(START, undefined, 99).speakerUid).toBe('u1');
			expect(late(START + MIN, undefined, -3).speakerUid).toBe('u2');
			expect(
				speakerAt({
					partStartedAt: START,
					now: START,
					plannedMs: MIN,
					speakMs: MIN,
					memberUids: [],
					lateCount: 2,
				}).speakerUid,
			).toBeNull();
		});

		it("is carried through speakerFromClock, with the clock's end", () => {
			const clock = addMinute(startClock(3 * MIN, START));
			expect(speakerFromClock(clock, START + 3 * MIN + 5_000, MIN, four, 1).speakerUid).toBe(
				'late',
			);
			expect(
				speakerFromClock(startClock(3 * MIN, START), START + 3 * MIN + 5_000, MIN, four, 1)
					.openTalk,
			).toBe(true);
			expect(speakerFromClock(clock, START + 70_000, MIN, four, 1).speakerUid).toBe('u2');
		});
	});

	describe('with 5 seconds to prepare between turns', () => {
		const GAP = 5_000;
		// A game of pairs with a minute each: 60 + 5 + 60.
		const PAIRS = 2 * MIN + GAP;
		const turn = (now: number, members: readonly string[], more = {}) =>
			speakerAt({
				partStartedAt: START,
				now: START + now,
				plannedMs: PAIRS,
				speakMs: MIN,
				gapMs: GAP,
				memberUids: members,
				...more,
			});

		it('a pair has a full minute each, and the second prepares in between', () => {
			expect(turn(MIN - 1, ['a', 'b'])).toMatchObject({ speakerUid: 'a', preparing: false });
			expect(turn(MIN, ['a', 'b'])).toMatchObject({
				speakerUid: 'b',
				preparing: true,
				endsAt: START + MIN + GAP,
			});
			expect(turn(MIN + GAP, ['a', 'b'])).toMatchObject({
				speakerUid: 'b',
				preparing: false,
				endsAt: START + PAIRS,
			});
			expect(turn(PAIRS, ['a', 'b']).openTalk).toBe(true);
		});

		it('a group of three among pairs has equal shares and ends with the pairs', () => {
			const slot = slotMsOf(PAIRS, MIN, 3, GAP);
			expect(slot).toBe(38_333);
			expect(PAIRS - (3 * slot + 2 * GAP)).toBeLessThan(3);
			const last = turn(PAIRS - 10, three);
			expect(last).toMatchObject({ speakerUid: 'u3', preparing: false });
			expect(START + PAIRS - last.endsAt).toBeLessThan(3);
		});

		it('nobody prepares after the last one', () => {
			expect(turn(PAIRS + 1, ['a', 'b'])).toMatchObject({ speakerUid: null, preparing: false });
		});

		it('a latecomer prepares only when the round has time for a turn', () => {
			const late = { lateCount: 1 };
			expect(turn(PAIRS + 1, ['a', 'b', 'late'], late).openTalk).toBe(true);
			const longer = { ...late, endsAt: START + PAIRS + MIN };
			expect(turn(PAIRS + 1, ['a', 'b', 'late'], longer)).toMatchObject({
				speakerUid: 'late',
				preparing: true,
			});
		});

		it('a stopped clock holds the time to prepare', () => {
			const clock = stopClock(startClock(PAIRS, START), START + MIN + 2_000);
			expect(speakerFromClock(clock, START + 9 * MIN, MIN, ['a', 'b'], 0, GAP)).toMatchObject({
				speakerUid: 'b',
				preparing: true,
			});
		});
	});

	it('never gives a zero-length slot', () => {
		expect(slotMsOf(0, MIN, 3)).toBe(1);
	});

	describe('from the game clock', () => {
		it('a stopped clock freezes the speaker and the time left in the minute', () => {
			const clock = stopClock(startClock(3 * MIN, START), START + MIN + 10_000);
			const during = speakerFromClock(clock, START + 99 * MIN, MIN, three);
			expect(during.speakerUid).toBe('u2');
			expect(speakerFromClock(clock, START + 5 * MIN, MIN, three)).toEqual(during);
		});

		it('run again resumes the same speaker with the time that was left', () => {
			const stopped = stopClock(startClock(3 * MIN, START), START + MIN + 10_000);
			const resumedAt = START + 30 * MIN;
			const clock = runClock(stopped, resumedAt);
			const speaker = speakerFromClock(clock, resumedAt, MIN, three);
			expect(speaker.speakerUid).toBe('u2');
			expect(speaker.endsAt - resumedAt).toBe(50_000);
		});

		it('"+ דקה" never moves the slots: the added minute is open talk at the end', () => {
			const clock = addMinute(startClock(3 * MIN, START));
			expect(speakerFromClock(clock, START + 3 * MIN + 1_000, MIN, three).openTalk).toBe(true);
			expect(speakerFromClock(clock, START + MIN, MIN, three).speakerUid).toBe('u2');
		});
	});
});

describe('lateCountOf', () => {
	const members = ['a', 'b', 'late'];

	it('counts the last members seated after the class entered the part', () => {
		expect(lateCountOf(members, { late: 200 }, 100)).toBe(1);
		expect(lateCountOf(members, { late: 200 }, 200)).toBe(0);
		expect(lateCountOf(members, { b: 150, late: 200 }, 100)).toBe(2);
	});

	it('counts nobody when nobody was late, or when the game is older than the field', () => {
		expect(lateCountOf(members, undefined, 100)).toBe(0);
		expect(lateCountOf(members, { a: 200 }, 100)).toBe(0);
		expect(lateCountOf(members, { late: 200 }, undefined)).toBe(0);
	});
});
