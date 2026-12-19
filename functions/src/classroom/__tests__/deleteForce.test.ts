import { deleteRemoved } from '../deleteRemoved/deleteRemoved';
import { ClassroomError } from '../classroomErrors';
import { FakeFirestore } from './fakeFirestore';

/** Forced delete (docs/ia/join-class-remove-lessons.md 12): any state, old lessons, a plan with its lessons. */

const HOME = 'jcClass_c1';
const TEACHER = 'teacher';
const OTHER_TEACHER = 'other';
const PLAN = 'plan1';

type Data = Record<string, unknown>;

interface Seed {
	creator?: string;
	parentId?: string;
	planId?: string | null;
	status?: string;
	settings?: Data;
}

function seedLesson(fake: FakeFirestore, id: string, options: Seed = {}): void {
	const { creator = TEACHER, parentId = HOME, planId = PLAN, status = 'live' } = options;
	fake.seed(`statements/${id}`, {
		statementId: id,
		parentId,
		parents: [parentId],
		statementType: 'question',
		creatorId: creator,
		statementSettings: {
			lessonPlan: { steps: ['waiting', 'opening', 'vote'], stepIndex: 2, status },
			...(planId ? { classLesson: { planId, gameId: 'g1' } } : {}),
			...options.settings,
		},
	});
	fake.seed(`statements/${id}-a`, { statementId: `${id}-a`, parentId: id, parents: [id] });
	fake.seed(`evaluations/e-${id}`, { statementId: `${id}-a`, parentId: id });
	fake.seed(`classTables/${id}--1`, { mainId: id });
}

function seedPlan(fake: FakeFirestore, planId = PLAN): void {
	fake.seed(`classPlans/${planId}`, { planId, ownerUid: TEACHER, title: 'Plan' });
	fake.seed(`classPlans/${planId}/games/g1`, { gameId: 'g1', planId, ownerUid: TEACHER });
}

const run = (fake: FakeFirestore, uid: string, req: Parameters<typeof deleteRemoved>[2]) =>
	deleteRemoved(fake.asFirestore(), uid, req);
const lesson = (mainId: string) => ({ kind: 'lesson' as const, mainId, force: true });
const plan = (planId = PLAN) => ({ kind: 'plan' as const, planId, force: true });

async function refused(p: Promise<unknown>, code: string, reason?: string): Promise<void> {
	await expect(p).rejects.toBeInstanceOf(ClassroomError);
	await expect(p).rejects.toMatchObject(reason ? { code, reason } : { code });
}

describe('forced delete of a lesson', () => {
	it.each(['live', 'paused', 'open', 'ended'])(
		'deletes a %s lesson that was never archived, with what the students wrote',
		async (status) => {
			const fake = new FakeFirestore();
			seedLesson(fake, 'l1', { status });
			seedLesson(fake, 'l2');
			await expect(run(fake, TEACHER, lesson('l1'))).resolves.toEqual({
				deleted: true,
				kind: 'lesson',
			});
			expect([...fake.docs.keys()].filter((path) => path.includes('l1'))).toEqual([]);
			expect(fake.read('statements/l2')).toBeDefined();
			expect(fake.read('evaluations/e-l2')).toBeDefined();
		},
	);

	it('deletes an old top-level lesson for its creator', async () => {
		const fake = new FakeFirestore();
		seedLesson(fake, 'old', { parentId: 'top', planId: null, status: 'paused' });
		await run(fake, TEACHER, lesson('old'));
		expect(fake.docs.size).toBe(0);
	});

	it('refuses anyone but the creator, also one who forged the creator map', async () => {
		const fake = new FakeFirestore();
		seedLesson(fake, 'l1');
		fake.seed('statements/l1', {
			...(fake.read('statements/l1') as Data),
			creator: { uid: OTHER_TEACHER },
		});
		await refused(run(fake, OTHER_TEACHER, lesson('l1')), 'permission-denied');
		expect(fake.read('statements/l1-a')).toBeDefined();
	});

	it('refuses a question that is not a lesson, a lesson-like answer, and a home', async () => {
		const fake = new FakeFirestore();
		fake.seed('statements/question1', {
			statementId: 'question1',
			parentId: 'top',
			creatorId: TEACHER,
		});
		seedLesson(fake, 'deepLesson', { parentId: 'someQuestion', planId: null });
		seedLesson(fake, HOME, {
			parentId: 'top',
			planId: null,
			settings: { classHome: { kind: 'class' } },
		});
		for (const id of ['question1', 'deepLesson']) {
			await refused(run(fake, TEACHER, lesson(id)), 'failed-precondition', 'not-deletable');
			expect(fake.read(`statements/${id}`)).toBeDefined();
		}
		// a home's id never gets past the request check
		await refused(run(fake, TEACHER, lesson(HOME)), 'invalid-argument');
		expect(fake.read(`statements/${HOME}`)).toBeDefined();
	});

	it.each(['agreementBallot', 'researchValidity'])(
		'refuses a question dressed as an old lesson that carries %s',
		async (field) => {
			const fake = new FakeFirestore();
			seedLesson(fake, 'old', { parentId: 'top', planId: null });
			fake.seed('statements/old', { ...(fake.read('statements/old') as Data), [field]: {} });
			await refused(run(fake, TEACHER, lesson('old')), 'failed-precondition', 'not-deletable');
			expect(fake.read('statements/old-a')).toBeDefined();
		},
	);

	it('without force a running lesson is still refused', async () => {
		const fake = new FakeFirestore();
		seedLesson(fake, 'l1', { settings: { lessonRemovedAt: 5 } });
		await refused(
			run(fake, TEACHER, { kind: 'lesson', mainId: 'l1' }),
			'failed-precondition',
			'lesson-running',
		);
	});
});

describe('forced delete of a plan', () => {
	it('takes every lesson of the plan and leaves other plans alone', async () => {
		const fake = new FakeFirestore();
		seedPlan(fake);
		seedPlan(fake, 'plan2');
		seedLesson(fake, 'l1', { status: 'paused' });
		seedLesson(fake, 'l2', { status: 'ended', settings: { lessonRemovedAt: 5 } });
		seedLesson(fake, 'keep', { planId: 'plan2' });
		await expect(run(fake, TEACHER, plan())).resolves.toEqual({ deleted: true, kind: 'plan' });
		expect([...fake.docs.keys()].sort()).toEqual([
			'classPlans/plan2',
			'classPlans/plan2/games/g1',
			'classTables/keep--1',
			'evaluations/e-keep',
			'statements/keep',
			'statements/keep-a',
		]);
	});

	it('takes the old lesson that has the plan’s own id', async () => {
		const fake = new FakeFirestore();
		seedPlan(fake, 'old');
		seedLesson(fake, 'old', { parentId: 'top', planId: null });
		await run(fake, TEACHER, plan('old'));
		expect(fake.docs.size).toBe(0);
	});

	it('refuses, and touches nothing, when another teacher made one of the lessons', async () => {
		const fake = new FakeFirestore();
		seedPlan(fake);
		seedLesson(fake, 'mine');
		seedLesson(fake, 'theirs', { creator: OTHER_TEACHER });
		const before = JSON.stringify([...fake.docs.entries()]);
		await refused(run(fake, TEACHER, plan()), 'failed-precondition', 'others-lessons');
		expect(JSON.stringify([...fake.docs.entries()])).toBe(before);
	});

	it('refuses anyone but the owner', async () => {
		const fake = new FakeFirestore();
		seedPlan(fake);
		await refused(run(fake, OTHER_TEACHER, plan()), 'permission-denied');
		expect(fake.read(`classPlans/${PLAN}`)).toBeDefined();
	});

	it('finishes a delete that stopped half-way, and answers deleted when nothing is left', async () => {
		const fake = new FakeFirestore();
		seedPlan(fake);
		fake.seed(`classPlans/${PLAN}`, {
			planId: PLAN,
			ownerUid: TEACHER,
			removedAt: 5,
			deletingAt: 5,
		});
		seedLesson(fake, 'l1', {
			status: 'ended',
			settings: { lessonRemovedAt: 5, lessonDeletingAt: 5 },
		});
		await run(fake, TEACHER, plan());
		expect(fake.docs.size).toBe(0);
		await expect(run(fake, TEACHER, plan())).resolves.toMatchObject({ deleted: true });
	});
});
