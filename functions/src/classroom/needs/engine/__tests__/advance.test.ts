import {
	addMinute,
	buildNeedsPlan,
	idleClock,
	runClock,
	startClock,
	stopClock,
} from '@freedi/shared-types';
import type { ClassGameSnapshot, ClassNeedsGame, GameClock } from '@freedi/shared-types';
import type { Firestore } from 'firebase-admin/firestore';
import { advanceIfDue } from '../advance';

const START = 1_000_000;
const PATH = 'classNeedsGames/m1';
const plan = buildNeedsPlan({
	settings: { classGameKind: 'needs' },
} as unknown as ClassGameSnapshot);
const stepOf = (key: string): number => plan.steps.findIndex((s) => s.key === key);

function gameAt(
	key: string,
	partIndex: number,
	clock: GameClock,
	more: Partial<ClassNeedsGame> = {},
) {
	return {
		mainId: 'm1',
		kind: 'needs',
		plan,
		stepIndex: stepOf(key),
		partIndex,
		clock,
		seq: 7,
		status: 'live',
		...more,
	};
}

type Doc = Record<string, unknown>;

/** One doc with Firestore's conditional update: a write on an older version fails with code 9. */
function setup(game?: object) {
	let doc = game as Doc | undefined;
	let version = 1;
	let writes = 0;
	let beforeWrite: (() => void) | null = null;
	const ref = {
		get: async () => ({ data: () => doc, updateTime: version }),
		update: async (patch: Doc, precondition?: { lastUpdateTime?: number }) => {
			beforeWrite?.();
			beforeWrite = null;
			if (precondition?.lastUpdateTime !== version) {
				throw Object.assign(new Error('stale'), { code: 9 });
			}
			doc = { ...doc, ...patch };
			version += 1;
			writes += 1;
		},
	};
	const firestore = {
		collection: (name: string) => ({
			doc: (id: string) => {
				expect(`${name}/${id}`).toBe(PATH);

				return ref;
			},
		}),
	} as unknown as Firestore;

	return {
		read: () => doc as unknown as ClassNeedsGame,
		writes: () => writes,
		/** Someone else writes the game doc between this nudge's read and its write. */
		interfere: (patch: Doc) => {
			beforeWrite = () => {
				doc = { ...doc, ...patch };
				version += 1;
			};
		},
		nudge: (now: number, seq = 7) => advanceIfDue(firestore, 'm1', seq, now),
	};
}

describe('advanceIfDue', () => {
	it('opens the next step with a full, running clock', async () => {
		const { read, nudge } = setup(gameAt('opening', 0, startClock(240_000, START)));
		expect(await nudge(START + 240_000)).toMatchObject({ moved: true, game: { seq: 8 } });
		const game = read();
		expect(game.plan.steps[game.stepIndex].key).toBe('side');
		expect(game.clock).toMatchObject({
			state: 'running',
			partStartedAt: START + 240_000,
			endsAt: START + 330_000,
		});
	});

	it('opens the next part before the next step', async () => {
		const { read, nudge } = setup(gameAt('needs', 0, startClock(180_000, START)));
		await nudge(START + 180_000);
		expect(read()).toMatchObject({ stepIndex: stepOf('needs'), partIndex: 1 });
	});

	it('waits for server work: the mixing part has no running clock', async () => {
		const { read, nudge } = setup(gameAt('needs', 1, startClock(90_000, START)));
		await nudge(START + 90_000);
		expect(read()).toMatchObject({
			stepIndex: stepOf('needsPick'),
			partIndex: 0,
			clock: { state: 'idle' },
		});
		expect(read().work).toMatchObject({ key: 'needsPick.mixing', status: 'running', attempt: 1 });
		expect(await nudge(START + 900_000, 8)).toMatchObject({ moved: false, refusal: 'not-due' });
	});

	it('moves once when thirty phones ask together', async () => {
		const { read, writes, nudge } = setup(gameAt('side', 0, startClock(90_000, START)));
		const answers = await Promise.all(Array.from({ length: 30 }, () => nudge(START + 90_000)));
		expect(answers.filter((a) => a.moved)).toHaveLength(1);
		expect(writes()).toBe(1);
		expect(read()).toMatchObject({ seq: 8, stepIndex: stepOf('tables') });
	});

	it('still moves when another field of the game changed in between', async () => {
		const { read, nudge, interfere } = setup(gameAt('side', 0, startClock(90_000, START)));
		interfere({ sent: { t1: { sentAt: 1, version: 1 } } });
		expect(await nudge(START + 90_000)).toMatchObject({ moved: true, game: { seq: 8 } });
		expect(read().sent).toEqual({ t1: { sentAt: 1, version: 1 } });
	});

	it('gives way when the teacher stopped the clock in between', async () => {
		const running = startClock(90_000, START);
		const { read, nudge, interfere } = setup(gameAt('side', 0, running));
		interfere({ clock: stopClock(running, START + 89_999), seq: 8 });
		expect(await nudge(START + 90_000)).toMatchObject({
			moved: false,
			refusal: 'moved',
			game: { seq: 8 },
		});
		expect(read().clock.state).toBe('stopped');
	});

	it('refuses a phone whose clock runs ahead', async () => {
		const { read, nudge } = setup(gameAt('side', 0, startClock(90_000, START)));
		expect(await nudge(START + 89_000)).toMatchObject({
			moved: false,
			refusal: 'not-due',
			game: { seq: 7 },
		});
		expect(read().seq).toBe(7);
	});

	it('does not move while the clock is stopped, and gives the lost time back', async () => {
		const stopped = stopClock(startClock(90_000, START), START + 60_000);
		expect(await setup(gameAt('side', 0, stopped)).nudge(START + 500_000)).toMatchObject({
			refusal: 'not-due',
		});
		const { nudge } = setup(gameAt('side', 0, runClock(stopped, START + 500_000)));
		expect(await nudge(START + 529_000)).toMatchObject({ moved: false });
		expect(await nudge(START + 530_000)).toMatchObject({ moved: true });
	});

	it('honours an added minute', async () => {
		const { nudge } = setup(gameAt('side', 0, addMinute(startClock(90_000, START))));
		expect(await nudge(START + 90_000)).toMatchObject({ moved: false });
		expect(await nudge(START + 150_000)).toMatchObject({ moved: true });
	});

	it.each(['paused', 'ended'])('does not move a game that is %s', async (status) => {
		const { nudge } = setup(gameAt('side', 0, startClock(90_000, START), { status }));
		expect(await nudge(START + 90_000)).toMatchObject({ moved: false, refusal: 'not-live' });
	});

	it('never starts by itself: step one waits for the teacher', async () => {
		const { nudge } = setup(gameAt('waiting', 0, idleClock()));
		expect(await nudge(START * 9)).toMatchObject({ moved: false, refusal: 'not-due' });
	});

	it('stays on Results when the last part ends', async () => {
		const { read, nudge } = setup(gameAt('results', 1, startClock(300_000, START)));
		await nudge(START + 300_000);
		expect(read()).toMatchObject({
			stepIndex: stepOf('results'),
			partIndex: 1,
			clock: { state: 'over' },
		});
		expect(await nudge(START + 900_000, 8)).toMatchObject({ moved: false });
	});

	it('answers quietly when there is no game', async () => {
		expect(await setup().nudge(START)).toEqual({ moved: false, refusal: 'no-game' });
	});
});
