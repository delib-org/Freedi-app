import type { LessonStatusAction } from '@freedi/shared-types';
import { setLessonStatus } from '../../fn_classSetLessonStatus';
import { setLessonRemoved } from '../../fn_classSetLessonRemoved';
import { startLesson } from '../../fn_classStartLesson';
import type { StartLessonCallDeps } from '../../fn_classStartLesson';
import { deleteRemoved } from '../../deleteRemoved/deleteRemoved';
import { beginLessonDelete } from '../../deleteRemoved/lessonGate';
import { FakeFirestore } from '../../__tests__/fakeFirestore';
import { newGame } from '../engine/newGame';
import { MAIN, NEEDS_SNAPSHOT, NeedsWorld, STUDENT, T0, TEACHER } from './needsWorld';

const setStatus = (world: NeedsWorld, action: LessonStatusAction, now: number) =>
	setLessonStatus(world.firestore, TEACHER, { mainId: MAIN, action }, () => now);

describe('the status of a lesson with a needs game', () => {
	it('stands while paused and gives the class its time back', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		const { seq } = world.game();
		await setStatus(world, 'pause', T0 + 30_000);
		expect(world.game()).toMatchObject({
			status: 'paused',
			seq: seq + 1,
			clock: { state: 'stopped' },
		});
		await setStatus(world, 'resume', T0 + 100_000);
		expect(world.game()).toMatchObject({
			status: 'live',
			clock: { state: 'running', endsAt: T0 + 160_000 },
		});
		expect(world.game().clockHeld).toBeUndefined();
	});

	it('does not run a clock the teacher herself had stopped', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		const { clock } = world.game();
		world.setGame({ clock: { ...clock, state: 'stopped', stoppedAt: T0 + 10_000 } });
		await setStatus(world, 'pause', T0 + 20_000);
		await setStatus(world, 'resume', T0 + 30_000);
		expect(world.game().clock).toMatchObject({ state: 'stopped', stoppedAt: T0 + 10_000 });
	});

	it('ends with the lesson', async () => {
		const world = new NeedsWorld();
		world.enter('results', 1, T0);
		await setStatus(world, 'end', T0 + 1_000);
		expect(world.game()).toMatchObject({ status: 'ended', clock: { state: 'stopped' } });
	});
});

describe('removing a lesson with a needs game', () => {
	const remove = (world: NeedsWorld) =>
		setLessonRemoved(world.firestore, TEACHER, { mainId: MAIN, removed: true }, () => T0);

	it('is allowed before the start and after the end, never in between', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		await expect(remove(world)).rejects.toMatchObject({ reason: 'lesson-running' });
		await setStatus(world, 'end', T0);
		expect(await remove(world)).toMatchObject({ removed: true });
		expect(await remove(new NeedsWorld())).toMatchObject({ removed: true });
	});

	it('is not deleted for good when it was started after it was removed', async () => {
		const world = new NeedsWorld();
		await remove(world);
		world.enter('side', 0, T0);
		await expect(
			deleteRemoved(world.firestore, TEACHER, { kind: 'lesson', mainId: MAIN } as never),
		).rejects.toMatchObject({ reason: 'lesson-running' });
	});

	it('stands still from the moment a forced delete begins', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		await beginLessonDelete(world.firestore, TEACHER, MAIN, true, () => T0 + 1_000);
		expect(world.game()).toMatchObject({ status: 'ended', clock: { state: 'stopped' } });
	});

	it('takes every document of the game with it, and none of another game', async () => {
		const world = new NeedsWorld();
		const own = [
			`classNeedsGames/${MAIN}/server/finals`,
			`classRawNeeds/${MAIN}--${STUDENT}`,
			`classNeedChoices/${MAIN}--${STUDENT}`,
			`classGroupProposals/${MAIN}--1`,
			`classComparisons/${MAIN}--${STUDENT}`,
			`classProposalChecks/${MAIN}--hash`,
		];
		for (const path of own) world.fake.seed(path, { mainId: MAIN });
		world.fake.seed(`classRawNeeds/m2--${STUDENT}`, { mainId: 'm2' });
		await remove(world);
		await deleteRemoved(world.firestore, TEACHER, { kind: 'lesson', mainId: MAIN } as never);
		for (const path of [...own, `classNeedsGames/${MAIN}`, `statements/${MAIN}`]) {
			expect(world.fake.read(path)).toBeUndefined();
		}
		expect(world.fake.read(`classRawNeeds/m2--${STUDENT}`)).toBeDefined();
	});
});

describe('starting a lesson from a plan of a needs game', () => {
	const deps: StartLessonCallDeps = (() => {
		let i = 0;

		return {
			now: () => T0,
			random: () => 0.25,
			newId: () => `id${++i}`,
			resolveUsers: async (uids: readonly string[]) =>
				uids.map((uid) => ({ uid, displayName: uid })),
			assertApprovedTeacher: async () => undefined,
		};
	})();

	function start(snapshot: object) {
		const fake = new FakeFirestore();
		const common = { planId: 'p1', ownerUid: TEACHER, createdAt: 1, lastUpdate: 1, order: 0 };
		fake.seed('classPlans/p1', { ...common, title: 'Phones at school' });
		fake.seed('classPlans/p1/games/g1', { ...common, gameId: 'g1', title: 'Phones', snapshot });
		fake.seed('classGames/g1', { ...common, gameId: 'g1', title: 'Phones', snapshot });
		const run = startLesson(
			fake.asFirestore(),
			{ uid: TEACHER, displayName: 'T' },
			{ planId: 'p1', gameId: 'g1', newMainId: 'new1' } as never,
			deps,
		);

		return { fake, run };
	}

	it('makes the game with the lesson: at the wait, with its clock idle', async () => {
		const { fake, run } = start(NEEDS_SNAPSHOT);
		await run;
		expect(fake.read('statements/new1')).toMatchObject({
			statementSettings: { classGameKind: 'needs', lessonPlan: { steps: ['waiting'] } },
		});
		expect(fake.read('classNeedsGames/new1')).toMatchObject({
			mainId: 'new1',
			question: 'What should the school do?',
			stepIndex: 0,
			partIndex: 0,
			seq: 0,
			status: 'live',
			clock: { state: 'idle' },
		});
	});

	it('refuses a plan that still lacks something, and makes nothing', async () => {
		const { fake, run } = start({ ...NEEDS_SNAPSHOT, introVideos: [] });
		await expect(run).rejects.toMatchObject({ reason: 'plan-not-ready' });
		expect(fake.read('statements/new1')).toBeUndefined();
	});

	it("makes no game doc for today's game", async () => {
		const { fake, run } = start({ ...NEEDS_SNAPSHOT, settings: {} });
		await run;
		expect(fake.read('statements/new1')).toBeDefined();
		expect(fake.read('classNeedsGames/new1')).toBeUndefined();
	});

	it('refuses a kind this server does not know', () => {
		const budget = { ...NEEDS_SNAPSHOT, settings: { classGameKind: 'budget' } };
		expect(() => newGame('x', budget, T0)).toThrow('cannot be played');
	});
});
