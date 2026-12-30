import type { ClassNeedsStudentRequest, ClassNeedsTeacherRequest } from '@freedi/shared-types';
import { needsStudent } from '../fn_classNeedsStudent';
import { needsTeacher } from '../fn_classNeedsTeacher';
import { goToStep } from '../engine/teacherMoves';
import { handlerOf } from '../steps';
import { MAIN, NeedsWorld, STUDENT, T0, TEACHER } from './needsWorld';

type Press = ClassNeedsTeacherRequest extends infer R
	? R extends { mainId: string }
		? Omit<R, 'mainId'>
		: never
	: never;

const press = (world: NeedsWorld, request: Press, now: number, uid = TEACHER) =>
	needsTeacher(
		world.firestore,
		uid,
		{ ...request, mainId: MAIN } as ClassNeedsTeacherRequest,
		() => now,
	);

describe('classNeedsTeacher', () => {
	it('starts the countdown once, however often she presses', async () => {
		const world = new NeedsWorld();
		expect(await press(world, { action: 'start' }, T0)).toEqual({ ok: true, seq: 1 });
		expect(world.at()).toBe('waiting.countdown');
		expect(world.game().clock).toMatchObject({ state: 'running', endsAt: T0 + 120_000 });
		expect(await press(world, { action: 'start' }, T0 + 5_000)).toEqual({ ok: true, seq: 1 });
		expect(world.game().clock.endsAt).toBe(T0 + 120_000);
	});

	it('stops and runs the clock without losing time', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		await press(world, { action: 'stopClock' }, T0 + 30_000);
		expect(world.game().clock).toMatchObject({ state: 'stopped', stoppedAt: T0 + 30_000 });
		await press(world, { action: 'runClock' }, T0 + 100_000);
		expect(world.game().clock).toMatchObject({ state: 'running', endsAt: T0 + 160_000 });
		expect(world.game().clock.stoppedAt).toBeUndefined();
	});

	it('adds a minute, also while the clock stands, but not to a part without a clock', async () => {
		const world = new NeedsWorld();
		expect(await press(world, { action: 'addMinute' }, T0)).toEqual({
			ok: false,
			reason: 'not-now',
		});
		world.enter('side', 0, T0);
		await press(world, { action: 'stopClock' }, T0 + 1_000);
		await press(world, { action: 'addMinute' }, T0 + 2_000);
		expect(world.game().clock).toMatchObject({ endsAt: T0 + 150_000, addedMs: 60_000 });
	});

	it('goes to any step with its full time, and back keeps what the class made', async () => {
		const world = new NeedsWorld();
		world.enter('groupProposal', 1, T0);
		const needs = [{ id: 'n1', text: 'Safety', n: 1 }];
		world.setGame({ needs: needs as never, needsState: 'frozen', needsVersion: 1 });
		await press(
			world,
			{ action: 'goTo', stepIndex: world.stepOf('side'), expectedSeq: 1 },
			T0 + 9_000,
		);
		expect(world.at()).toBe('side.choose');
		expect(world.game()).toMatchObject({
			clock: { state: 'running', endsAt: T0 + 99_000 },
			needs,
			needsVersion: 1,
		});
	});

	it('going back to the first step runs its countdown, without a second start', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		await press(world, { action: 'goTo', stepIndex: 0, expectedSeq: 1 }, T0);
		expect(world.at()).toBe('waiting.countdown');
	});

	it('does not go where a step refuses, or to a step that is not there', async () => {
		const world = new NeedsWorld();
		const refusing = () => ({ refusal: async () => 'no-groups' });
		expect(await goToStep(world.firestore, MAIN, 4, 0, T0, refusing)).toEqual({
			ok: false,
			reason: 'no-groups',
		});
		expect(await press(world, { action: 'goTo', stepIndex: 40, expectedSeq: 0 }, T0)).toMatchObject(
			{ ok: false },
		);
		await expect(
			press(world, { action: 'goTo', stepIndex: -1, expectedSeq: 0 }, T0),
		).rejects.toMatchObject({
			code: 'invalid-argument',
		});
		expect(world.game().seq).toBe(0);
	});

	it('does not restart a step on a second tap, but goes there when the class moved meanwhile', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		const seen = world.game().seq;
		const goTo = (stepIndex: number, expectedSeq: number, now: number) =>
			press(world, { action: 'goTo', stepIndex, expectedSeq }, now);
		await goTo(world.stepOf('opening'), seen, T0 + 1_000);
		const { endsAt } = world.game().clock;
		expect(await goTo(world.stepOf('opening'), seen, T0 + 2_000)).toMatchObject({ ok: true });
		expect(world.game().clock.endsAt).toBe(endsAt);
		await goTo(world.stepOf('tables'), seen, T0 + 3_000);
		expect(world.at()).toBe('tables.seat');
		await goTo(world.stepOf('tables'), world.game().seq, T0 + 9_000);
		expect(world.game().clock.partStartedAt).toBe(T0 + 9_000);
	});

	it('leaves work that another server is doing to that server', async () => {
		const world = new NeedsWorld();
		world.enter('needsPick', 0, T0);
		const { seq, stepIndex, work } = world.game();
		for (const request of [
			{ action: 'start' },
			{ action: 'addMinute' },
			{ action: 'openPart', expectedSeq: seq - 1 },
			{ action: 'goTo', stepIndex, expectedSeq: seq - 1 },
		] as const) {
			await press(world, request, T0 + 1);
		}
		expect(world.at()).toBe('needsPick.mixing');
		expect(world.game().work).toEqual(work);
	});

	it('opens the pick early from the review, once', async () => {
		const world = new NeedsWorld();
		world.enter('needsPick', 1, T0);
		const { seq } = world.game();
		await press(world, { action: 'openPart', expectedSeq: seq }, T0 + 5_000);
		expect(world.at()).toBe('needsPick.pick');
		await press(world, { action: 'openPart', expectedSeq: seq }, T0 + 6_000);
		expect(world.at()).toBe('needsPick.pick');
		expect(
			await press(world, { action: 'openPart', expectedSeq: world.game().seq }, T0 + 7_000),
		).toEqual({ ok: false, reason: 'not-now' });
	});

	it.each(['needs', 'groupProposal'])(
		'goes on from the round of %s to the writing, once',
		async (step) => {
			const world = new NeedsWorld();
			// The needs step opens with the explanation: its round is the next part.
			world.enter(step, step === 'needs' ? 1 : 0, T0);
			const { seq } = world.game();
			await press(world, { action: 'openPart', expectedSeq: seq }, T0 + 5_000);
			expect(world.at()).toBe(`${step}.write`);
			expect(
				await press(world, { action: 'openPart', expectedSeq: world.game().seq }, T0 + 6_000),
			).toEqual({ ok: false, reason: 'not-now' });
		},
	);

	it('ends the explanation early, and skips it once the class has its needs', async () => {
		const world = new NeedsWorld();
		world.enter('needs', 0, T0);
		expect(world.at()).toBe('needs.explain');
		await press(world, { action: 'openPart', expectedSeq: world.game().seq }, T0 + 5_000);
		expect(world.at()).toBe('needs.round');

		world.setGame({ needsState: 'proposed' });
		world.enter('side', 0, T0 + 6_000);
		world.enter('needs', 0, T0 + 7_000);
		expect(world.at()).toBe('needs.round');
	});

	it('changes nothing while the lesson is paused', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		world.setGame({ status: 'paused' });
		const before = world.game();
		for (const request of [
			{ action: 'stopClock' },
			{ action: 'addMinute' },
			{ action: 'goTo', stepIndex: 1, expectedSeq: 1 },
		] as const) {
			expect(await press(world, request, T0 + 1)).toEqual({ ok: false, reason: 'not-live' });
		}
		expect(world.game()).toEqual(before);
	});

	it('refuses a student, a missing game and an action of a later phase', async () => {
		const world = new NeedsWorld();
		await expect(press(world, { action: 'start' }, T0, STUDENT)).rejects.toMatchObject({
			code: 'permission-denied',
		});
		await expect(press(world, { action: 'showVideo', videoIndex: 1 }, T0)).rejects.toMatchObject({
			code: 'invalid-argument',
		});
		world.fake.docs.delete(`classNeedsGames/${MAIN}`);
		await expect(press(world, { action: 'start' }, T0)).rejects.toMatchObject({
			code: 'not-found',
		});
	});
});

describe('classNeedsStudent', () => {
	const nudge = (world: NeedsWorld, now: number, expectedSeq: unknown = world.game().seq) =>
		needsStudent(
			world.firestore,
			STUDENT,
			{ action: 'nudge', mainId: MAIN, expectedSeq } as ClassNeedsStudentRequest,
			() => now,
		);

	it('moves the class when the time is up, and not before', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		expect(await nudge(world, T0 + 60_000)).toEqual({ ok: false, reason: 'not-now' });
		expect(await nudge(world, T0 + 90_000)).toMatchObject({ ok: true });
		expect(world.at()).toBe('tables.seat');
	});

	it('tells a late phone where the class already is', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		const { seq } = world.game();
		expect(await nudge(world, T0 + 1, seq - 1)).toEqual({ ok: true, seq });
	});

	it('refuses a nudge without a number, and anything else a phone may send', async () => {
		const world = new NeedsWorld();
		await expect(nudge(world, T0, 'x')).rejects.toMatchObject({ code: 'invalid-argument' });
		await expect(
			needsStudent(world.firestore, STUDENT, {
				action: 'start',
				mainId: MAIN,
			} as unknown as ClassNeedsStudentRequest),
		).rejects.toMatchObject({ code: 'invalid-argument' });
	});
});

describe('handlerOf', () => {
	it('refuses a step type this server does not know', () => {
		expect(() => handlerOf({ type: 'dance' })).toThrow(RangeError);
	});
});
