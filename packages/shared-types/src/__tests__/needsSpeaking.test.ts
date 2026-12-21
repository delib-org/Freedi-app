import {
	addMinute,
	runClock,
	slotMsOf,
	speakerAt,
	speakerFromClock,
	startClock,
	stopClock,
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
