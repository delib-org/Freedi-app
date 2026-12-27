import type { ClassStartLessonRequest, User } from '@freedi/shared-types';
import { startLesson } from '../fn_classStartLesson';
import { libraryFor, readPlanLibrary } from '../planLibrary';
import { FakeFirestore } from './fakeFirestore';

/** The games library (docs/ia/join-class-plan-library.md): the admins' plans, for every teacher. */

const TEACHER: User = { uid: 'teacher', displayName: 'Noa' };

const snapshot = {
	questions: [{ key: 'b', text: 'Report or keep quiet?', order: 0, classRole: 'challenge' }],
	paragraphs: [],
	introVideos: [],
	settings: {},
};

function seedPlan(fake: FakeFirestore, id: string, ownerUid: string, over: object = {}): void {
	const base = { planId: id, ownerUid, title: `Plan ${id}`, createdAt: 1, lastUpdate: 1 };
	fake.seed(`classPlans/${id}`, { ...base, ...over });
	fake.seed(`classPlans/${id}/games/${id}-g`, { ...base, gameId: `${id}-g`, order: 0, snapshot });
}

function seeded(): FakeFirestore {
	const fake = new FakeFirestore();
	fake.seed('usersV2/admin', { systemAdmin: true });
	fake.seed('usersV2/other', { systemAdmin: false });
	seedPlan(fake, 'old', 'admin');
	seedPlan(fake, 'new', 'admin', { lastUpdate: 9, coverUrl: 'https://pic' });
	seedPlan(fake, 'archived', 'admin', { removedAt: 5 });
	seedPlan(fake, 'private', 'other');
	fake.seed('classPlans/empty', { planId: 'empty', ownerUid: 'admin', title: 'x', lastUpdate: 1 });

	return fake;
}

const start = (fake: FakeFirestore, planId: string) =>
	startLesson(
		fake.asFirestore(),
		TEACHER,
		{ planId, gameId: `${planId}-g`, newMainId: 'mine', classId: null } as ClassStartLessonRequest,
		{ now: () => 1_800_000_000_000, random: () => 0.25, resolveUsers: async () => [] },
	);

describe('the games library', () => {
	it("holds every admin's plans that can be used, newest first, and nobody else's", async () => {
		const plans = libraryFor(TEACHER.uid, await readPlanLibrary(seeded().asFirestore()));
		expect(plans.map((plan) => plan.planId)).toEqual(['new', 'old']);
		expect(plans[0]).toMatchObject({ coverUrl: 'https://pic', games: [{ gameId: 'new-g' }] });
		expect(JSON.stringify(plans)).not.toContain('admin');
	});

	it("leaves an admin's own plans out of what that admin is shown", async () => {
		expect(libraryFor('admin', await readPlanLibrary(seeded().asFirestore()))).toEqual([]);
	});

	it('is empty when there is no system admin', async () => {
		expect(await readPlanLibrary(new FakeFirestore().asFirestore())).toEqual([]);
	});

	it("starts a game from an admin's plan, as the teacher's own game", async () => {
		const fake = seeded();
		await start(fake, 'new');
		expect(fake.read('statements/mine')).toMatchObject({ creatorId: TEACHER.uid });
		expect(fake.read('classPlans/new')).toMatchObject({ ownerUid: 'admin', lastUpdate: 9 });
	});

	it('refuses an archived plan, and a plan of a teacher who is not an admin', async () => {
		const fake = seeded();
		await expect(start(fake, 'archived')).rejects.toMatchObject({ code: 'not-found' });
		await expect(start(fake, 'private')).rejects.toMatchObject({ code: 'permission-denied' });
		expect(fake.list('statements')).toHaveLength(0);
	});
});
