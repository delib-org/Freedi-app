import { CLASS_PLAN_COVERS_PER_DAY } from '@freedi/shared-types';
import type { CoverProvider } from '../../agora/libraryCoverProvider';
import { ClassroomError } from '../classroomErrors';
import {
	countPlanCover,
	coverSourceOfPlan,
	planCoverObjectPath,
	runPlanCover,
	type CoverBucket,
	type PlanCoverDeps,
} from '../planCover';
import { FakeFirestore } from './fakeFirestore';

const PLAN = 'plan1';
const OWNER = 'teacher';
const T0 = Date.UTC(2026, 11, 22, 10, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

function makeProvider(overrides: Partial<CoverProvider> = {}): CoverProvider {
	return {
		writeBrief: jest.fn(async () => 'A calm yard at break time'),
		flagged: jest.fn(async () => false),
		paint: jest.fn(async () => Buffer.from('webp')),
		...overrides,
	};
}

function makeBucket(): CoverBucket & { saved: string[]; deleted: string[] } {
	const saved: string[] = [];
	const deleted: string[] = [];

	return {
		name: 'bucket',
		saved,
		deleted,
		file: (path: string) => ({
			save: async () => void saved.push(path),
			delete: async () => void deleted.push(path),
		}),
	};
}

function seed(plan: Record<string, unknown> = {}): FakeFirestore {
	const fake = new FakeFirestore();
	fake.seed(`classPlans/${PLAN}`, {
		planId: PLAN,
		title: 'The yard at break',
		ownerUid: OWNER,
		createdAt: T0,
		lastUpdate: T0,
		...plan,
	});
	fake.seed(`classPlans/${PLAN}/games/g1`, {
		gameId: 'g1',
		planId: PLAN,
		ownerUid: OWNER,
		title: 'Game',
		order: 0,
		snapshot: {
			questions: [
				{ key: 'a', text: 'a guiding one', order: 0 },
				{ key: 'b', text: 'Who owns the yard?', classRole: 'challenge', order: 1 },
			],
		},
	});

	return fake;
}

function deps(
	provider: CoverProvider,
	bucket: CoverBucket,
	now: () => number = () => T0,
): PlanCoverDeps {
	return { provider, bucket, emulatorHost: undefined, now };
}

const run = (
	fake: FakeFirestore,
	d: PlanCoverDeps,
	action: 'paint' | 'remove',
	uid = OWNER,
): ReturnType<typeof runPlanCover> =>
	runPlanCover(fake.asFirestore(), d, uid, { planId: PLAN, action });

async function expectRefusal(promise: Promise<unknown>, code: string, reason?: string) {
	await expect(promise).rejects.toBeInstanceOf(ClassroomError);
	await expect(promise).rejects.toMatchObject(reason ? { code, reason } : { code });
}

describe('plan cover: the source text', () => {
	it('uses the title and the challenge question, nothing else', () => {
		const fake = seed();
		const games = fake.list(`classPlans/${PLAN}/games`) as never[];
		const source = coverSourceOfPlan({ title: 'The yard' }, games);

		expect(source.title).toBe('The yard');
		expect(source.challengeQuestion).toBe('Who owns the yard?');
	});
});

describe('plan cover: the daily counter', () => {
	it('starts at one on a new day and stops at the limit', () => {
		expect(countPlanCover({}, T0)).toEqual({ coversDay: '2026-12-22', coversToday: 1 });
		const full = { coversDay: '2026-12-22', coversToday: CLASS_PLAN_COVERS_PER_DAY };
		expect(countPlanCover(full, T0)).toBeNull();
		expect(countPlanCover(full, T0 + DAY)).toEqual({ coversDay: '2026-12-23', coversToday: 1 });
	});
});

describe('classPlanCover paint', () => {
	it('stores the picture, writes its url on the plan and counts it', async () => {
		const fake = seed();
		const bucket = makeBucket();
		const out = await run(fake, deps(makeProvider(), bucket), 'paint');

		const stored = fake.read(`classPlans/${PLAN}`) as Record<string, unknown>;
		expect(bucket.saved).toEqual([planCoverObjectPath(PLAN, T0)]);
		expect(stored.coverUrl).toBe(out.coverUrl);
		expect(stored.coverPath).toBe(planCoverObjectPath(PLAN, T0));
		expect(stored.coversToday).toBe(1);
		expect(out.remainingToday).toBe(CLASS_PLAN_COVERS_PER_DAY - 1);
	});

	it('replaces an old picture and deletes its file', async () => {
		const fake = seed({ coverUrl: 'https://old', coverPath: 'classPlans/plan1/old.webp' });
		const bucket = makeBucket();
		await run(
			fake,
			deps(makeProvider(), bucket, () => T0 + 5),
			'paint',
		);

		expect(bucket.deleted).toEqual(['classPlans/plan1/old.webp']);
		expect((fake.read(`classPlans/${PLAN}`) as { coverUrl: string }).coverUrl).not.toBe(
			'https://old',
		);
	});

	it('refuses an eleventh picture in a day and paints nothing', async () => {
		const fake = seed({ coversDay: '2026-12-22', coversToday: CLASS_PLAN_COVERS_PER_DAY });
		const provider = makeProvider();
		await expectRefusal(
			run(fake, deps(provider, makeBucket()), 'paint'),
			'resource-exhausted',
			'cover-limit',
		);
		expect(provider.paint).not.toHaveBeenCalled();
	});

	it('refuses a prompt the moderation flags, and does not charge the day', async () => {
		const fake = seed();
		const provider = makeProvider({ flagged: jest.fn(async () => true) });
		await expectRefusal(
			run(fake, deps(provider, makeBucket()), 'paint'),
			'invalid-argument',
			'cover-refused',
		);
		expect(provider.paint).not.toHaveBeenCalled();
		expect((fake.read(`classPlans/${PLAN}`) as { coversToday: number }).coversToday).toBe(0);
	});

	it('gives the picture back when the painting fails', async () => {
		const fake = seed();
		const provider = makeProvider({
			paint: jest.fn(async () => {
				throw new Error('model down');
			}),
		});
		await expect(run(fake, deps(provider, makeBucket()), 'paint')).rejects.toThrow('model down');
		expect((fake.read(`classPlans/${PLAN}`) as { coversToday: number }).coversToday).toBe(0);
	});

	it('is for the owner only, and not for an archived or deleted plan', async () => {
		await expectRefusal(
			run(seed(), deps(makeProvider(), makeBucket()), 'paint', 'someone-else'),
			'permission-denied',
		);
		await expectRefusal(
			run(seed({ removedAt: T0 }), deps(makeProvider(), makeBucket()), 'paint'),
			'failed-precondition',
		);
		await expectRefusal(
			run(seed({ deletingAt: T0 }), deps(makeProvider(), makeBucket()), 'paint'),
			'failed-precondition',
			'being-deleted',
		);
	});

	it('never sends a student word: only the title and the question reach the model', async () => {
		const fake = seed();
		fake.seed('statements/lesson', { statement: 'STUDENT-SECRET' });
		const provider = makeProvider();
		await run(fake, deps(provider, makeBucket()), 'paint');
		const seen = JSON.stringify((provider.writeBrief as jest.Mock).mock.calls);

		expect(seen).toContain('Who owns the yard?');
		expect(seen).not.toContain('STUDENT-SECRET');
	});
});

describe('classPlanCover remove', () => {
	it('clears the url and deletes the file', async () => {
		const fake = seed({ coverUrl: 'https://old', coverPath: 'classPlans/plan1/old.webp' });
		const bucket = makeBucket();
		await run(fake, deps(makeProvider(), bucket), 'remove');

		const stored = fake.read(`classPlans/${PLAN}`) as Record<string, unknown>;
		expect(stored.coverUrl).toBeUndefined();
		expect(stored.coverPath).toBeUndefined();
		expect(bucket.deleted).toEqual(['classPlans/plan1/old.webp']);
	});

	it('does not count against the day, and a plan without a picture is a no-op', async () => {
		const fake = seed();
		await expect(run(fake, deps(makeProvider(), makeBucket()), 'remove')).resolves.toEqual({});
		expect(
			(fake.read(`classPlans/${PLAN}`) as { coversToday?: number }).coversToday,
		).toBeUndefined();
	});

	it('is for the owner only', async () => {
		await expectRefusal(
			run(seed({ coverUrl: 'x' }), deps(makeProvider(), makeBucket()), 'remove', 'someone-else'),
			'permission-denied',
		);
	});
});
