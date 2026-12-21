import { sweepNeedsGames, WORK_STALE_MS } from '../fn_classNeedsSweep';
import { goToStep } from '../engine/teacherMoves';
import { runOwedWork } from '../engine/work';
import type { StepHandler } from '../steps/stepHandler';
import { handlerOf } from '../steps';
import { MAIN, NeedsWorld, T0 } from './needsWorld';

jest.mock('../../../config/openai-chat', () => ({ callLLM: jest.fn() }));

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));

jest.mock('../engine/pause', () => ({ pause: jest.fn() }));

/** The class has its needs, so no step asks the AI for new ones. */
const WITH_NEEDS = {
	needs: [{ needId: 'n1', text: 'Need', sourceCount: 1 }],
	needsState: 'proposed',
	needsVersion: 1,
};

/** The real handlers, with some step types replaced. */
const withHandlers =
	(replaced: Record<string, StepHandler>) =>
	(step: { type: string }): StepHandler =>
		replaced[step.type] ?? handlerOf(step);

describe('runOwedWork', () => {
	it('runs the work of an untimed part and opens the next part with a full clock', async () => {
		const world = new NeedsWorld();
		world.enter('needsPick', 0, T0);
		const work = jest.fn(async () => undefined);
		await runOwedWork(world.firestore, world.game(), {
			now: () => T0 + 8_000,
			handlers: withHandlers({ needsPick: { work } }),
		});
		expect(work).toHaveBeenCalledTimes(1);
		expect(world.at()).toBe('needsPick.review');
		expect(world.game()).toMatchObject({
			clock: { state: 'running', endsAt: T0 + 68_000 },
		});
		expect(world.game().work).toBeUndefined();
	});

	it('closes the step the class left before the entered step works', async () => {
		const world = new NeedsWorld();
		world.enter('needs', 1, T0);
		const order: string[] = [];
		const handlers = withHandlers({
			needsInput: { close: async () => void order.push('close needs') },
			needsPick: { work: async () => void order.push('mix') },
		});
		const moved = await goToStep(world.firestore, MAIN, world.stepOf('needsPick'), 0, T0, handlers);
		if (!moved.ok) throw new Error('the move was refused');
		await runOwedWork(world.firestore, moved.game, { now: () => T0, handlers });
		expect(order).toEqual(['close needs', 'mix']);
	});

	it('keeps a close that is still owed when the teacher moves on, unless that step is entered again', async () => {
		const world = new NeedsWorld();
		world.enter('needs', 1, T0);
		world.setGame({
			...WITH_NEEDS,
			groups: [{ tableId: 'm1--1', n: 1, nameIndex: 0, size: 3 }],
		});
		const handlers = withHandlers({
			needsInput: { close: async () => undefined },
			needsPick: { close: async () => undefined },
		});
		const [needs, pick] = [world.stepOf('needs'), world.stepOf('needsPick')];
		const go = (step: number) =>
			goToStep(world.firestore, MAIN, step, world.game().seq, T0, handlers);
		await go(pick);
		await go(pick);
		expect(world.game().work?.closesSteps).toEqual([needs]);
		await go(pick + 1);
		expect(world.game().work?.closesSteps).toEqual([needs, pick]);
		await go(pick);
		expect(world.game().work?.closesSteps).toEqual([needs]);
		await go(needs);
		expect(world.game().work).toBeUndefined();
	});

	it('closes nothing when the teacher goes back', async () => {
		const world = new NeedsWorld();
		world.enter('needsPick', 2, T0);
		const handlers = withHandlers({ needsPick: { close: async () => undefined } });
		await goToStep(world.firestore, MAIN, world.stepOf('side'), 0, T0, handlers);
		expect(world.game().work).toBeUndefined();
	});

	it('tries once more after a failure, then leaves the part to the teacher', async () => {
		const world = new NeedsWorld();
		world.enter('needsPick', 0, T0);
		const work = jest.fn(async () => {
			throw new Error('the model is down');
		});
		await runOwedWork(world.firestore, world.game(), {
			now: () => T0,
			handlers: withHandlers({ needsPick: { work } }),
		});
		expect(work).toHaveBeenCalledTimes(2);
		expect(world.at()).toBe('needsPick.mixing');
		expect(world.game().work).toMatchObject({ status: 'failed', attempt: 2 });
	});

	it('leaves the class alone when the teacher moved it while the work ran', async () => {
		const world = new NeedsWorld();
		world.enter('needsPick', 0, T0);
		await runOwedWork(world.firestore, world.game(), {
			now: () => T0,
			handlers: withHandlers({
				needsPick: {
					work: async () => void (await goToStep(world.firestore, MAIN, 2, 0, T0 + 1)),
				},
			}),
		});
		expect(world.at()).toBe('side.choose');
	});

	it('holds the clock of a part that opens while the lesson is paused', async () => {
		const world = new NeedsWorld();
		world.enter('needsPick', 0, T0);
		world.setGame({ ...WITH_NEEDS, status: 'paused' });
		await runOwedWork(world.firestore, world.game());
		expect(world.at()).toBe('needsPick.review');
		expect(world.game()).toMatchObject({ clock: { state: 'stopped' }, clockHeld: true });
	});
});

describe('sweepNeedsGames', () => {
	it('plays a whole game with no device awake, and rests at Results', async () => {
		const world = new NeedsWorld();
		world.enter('waiting', 1, T0);
		world.setGame(WITH_NEEDS);
		world.proposalsSent();
		const seen = [world.at()];
		let now = T0;
		for (let minute = 0; minute < 60; minute++) {
			now += 60_000;
			jest.spyOn(Date, 'now').mockReturnValue(now);
			await sweepNeedsGames(world.firestore, now);
			if (world.at() !== seen[seen.length - 1]) seen.push(world.at());
		}
		jest.restoreAllMocks();
		expect(seen).toEqual([
			'waiting.countdown',
			'opening.watch',
			'side.choose',
			'tables.seat',
			'needs.round',
			'needs.write',
			'needsPick.review',
			'needsPick.pick',
			'groupProposal.round',
			'groupProposal.write',
			'compare.place',
			'results.talk',
		]);
		expect(world.game().clock.state).toBe('over');
		expect(await sweepNeedsGames(world.firestore, now + 60_000)).toEqual({ moved: 0, resumed: 0 });
	});

	it('leaves alone a part that is only just over, a stopped clock and a paused game', async () => {
		const world = new NeedsWorld();
		world.enter('side', 0, T0);
		expect(await sweepNeedsGames(world.firestore, T0 + 92_000)).toMatchObject({ moved: 0 });
		world.setGame({ status: 'paused' });
		expect(await sweepNeedsGames(world.firestore, T0 + 900_000)).toMatchObject({ moved: 0 });
	});

	it('runs again the work of a server that died, but not work that may still be running', async () => {
		const world = new NeedsWorld();
		world.enter('needsPick', 0, T0);
		world.setGame(WITH_NEEDS);
		expect(await sweepNeedsGames(world.firestore, T0 + WORK_STALE_MS - 1)).toMatchObject({
			resumed: 0,
		});
		expect(await sweepNeedsGames(world.firestore, T0 + WORK_STALE_MS)).toMatchObject({
			resumed: 1,
		});
		expect(world.at()).toBe('needsPick.review');
	});

	it('leaves the work of a paused game until the game goes on', async () => {
		const world = new NeedsWorld();
		world.enter('needsPick', 0, T0);
		world.setGame({ status: 'paused' });
		expect(await sweepNeedsGames(world.firestore, T0 + WORK_STALE_MS)).toMatchObject({
			resumed: 0,
		});
	});

	it('gives up on work that died twice', async () => {
		const world = new NeedsWorld();
		world.enter('needsPick', 0, T0);
		const { work } = world.game();
		if (!work) throw new Error('no work');
		world.setGame({ work: { ...work, attempt: 2 } });
		await sweepNeedsGames(world.firestore, T0 + WORK_STALE_MS);
		expect(world.at()).toBe('needsPick.mixing');
		expect(world.game().work?.status).toBe('failed');
	});
});
