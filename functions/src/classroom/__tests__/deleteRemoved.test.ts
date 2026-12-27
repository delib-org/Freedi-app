import type { Firestore } from 'firebase-admin/firestore';
import { deleteRemoved } from '../deleteRemoved/deleteRemoved';
import { ClassroomError } from '../classroomErrors';
import { FakeFirestore } from './fakeFirestore';

const MAIN = 'lessonA';
const OTHER = 'lessonB';
const HOME = 'jcClass_c1';
const TEACHER = 'teacher';
const CO_TEACHER = 'coTeacher';
const STRANGER = 'stranger';
const PLAN = 'plan1';
const GAME = 'game1';
const REMOVED_AT = 1_800_000_000_000;
const CODE = '123456';
const SESSION = 'session1';

async function expectRefusal(
	promise: Promise<unknown>,
	code: string,
	reason?: string,
): Promise<void> {
	await expect(promise).rejects.toBeInstanceOf(ClassroomError);
	await expect(promise).rejects.toMatchObject(reason ? { code, reason } : { code });
}

interface LessonOptions {
	removed?: boolean;
	plan?: Record<string, unknown>;
	creator?: string;
	extraSettings?: Record<string, unknown>;
}

function seedLesson(
	fake: FakeFirestore,
	id: string,
	code: string,
	options: LessonOptions = {},
): void {
	const {
		removed = true,
		plan = { steps: ['waiting', 'opening'], stepIndex: 0, status: 'ended' },
	} = options;
	fake.seed(`statements/${id}`, {
		statementId: id,
		parentId: HOME,
		topParentId: HOME,
		parents: [HOME],
		statementType: 'question',
		creatorId: options.creator ?? TEACHER,
		creator: { uid: options.creator ?? TEACHER, displayName: 'T' },
		statementSettings: {
			lessonPlan: plan,
			classCode: code,
			classLesson: { planId: PLAN, gameId: GAME, className: 'Class', lessonName: id },
			...(removed ? { lessonRemovedAt: REMOVED_AT } : {}),
			...options.extraSettings,
		},
	});
	fake.seed(`classCodes/${code}`, { mainId: id, createdAt: 1 });
	fake.seed(`classTables/${id}--1`, { mainId: id, n: 1 });
	fake.seed(`classSides/s1--${id}`, { mainId: id, uid: 's1' });
	fake.seed(`classSideLocks/${id}`, { mainId: id });
	fake.seed(`classNameClaims/${id}--noa`, { mainId: id, uid: 's1' });
	fake.seed(`classSeatClaims/s1--${id}`, { mainId: id });
	fake.seed(`classLanguageFlags/f-${id}`, { mainId: id });
	fake.seed(`classRegistrationSeats/${id}--r1`, { mainId: id });
	fake.seed(`statementsSubscribe/${TEACHER}--${id}`, {
		statementId: id,
		userId: TEACHER,
		role: 'admin',
	});
	fake.seed(`statementsSubscribe/s1--${id}`, { statementId: id, userId: 's1', role: 'member' });
	// questions, a proposal, and a reply that carries no `parents` (found by walking parentId)
	fake.seed(`statements/${id}-q`, { statementId: `${id}-q`, parentId: id, parents: [HOME, id] });
	fake.seed(`statements/${id}-p`, {
		statementId: `${id}-p`,
		parentId: `${id}-q`,
		parents: [HOME, id, `${id}-q`],
	});
	fake.seed(`statements/${id}-r`, { statementId: `${id}-r`, parentId: `${id}-p` });
	fake.seed(`evaluations/e-${id}`, { statementId: `${id}-p`, parentId: `${id}-q` });
	fake.seed(`votes/v-${id}`, { parentId: `${id}-q`, statementId: `${id}-p` });
	fake.seed(`statementsSubscribe/s1--${id}-q`, { statementId: `${id}-q`, userId: 's1' });
}

function seed(options: LessonOptions = {}): FakeFirestore {
	const fake = new FakeFirestore();
	fake.seed(`statements/${HOME}`, {
		statementId: HOME,
		parentId: 'top',
		statementSettings: { classHome: { kind: 'class' } },
	});
	fake.seed(`statementsSubscribe/${TEACHER}--${HOME}`, { statementId: HOME, role: 'admin' });
	fake.seed(`classPlans/${PLAN}`, { planId: PLAN, ownerUid: TEACHER, title: 'Plan' });
	fake.seed(`classPlans/${PLAN}/games/${GAME}`, {
		gameId: GAME,
		planId: PLAN,
		ownerUid: TEACHER,
		title: 'Game',
	});
	fake.seed(`classPlans/${PLAN}/intro/block1`, { text: 'x' });
	fake.seed(`classPlans/${PLAN}/games/${GAME}/notes/n1`, { text: 'deep' });
	seedLesson(fake, MAIN, CODE, options);
	seedLesson(fake, OTHER, '654321', { removed: false });

	return fake;
}

const lesson = (id = MAIN) => ({ kind: 'lesson' as const, mainId: id });
const run = (
	fake: FakeFirestore,
	uid: string,
	req: Parameters<typeof deleteRemoved>[2],
	fs: Firestore = fake.asFirestore(),
) => deleteRemoved(fs, uid, req);
const exists = (fake: FakeFirestore, path: string): boolean => fake.read(path) !== undefined;

describe('classDeleteRemoved: lesson', () => {
	it('deletes the lesson and everything it owns, and nothing of anything else', async () => {
		const fake = seed();
		const before = new Set(fake.docs.keys());
		const res = await run(fake, TEACHER, lesson());
		expect(res).toEqual({ deleted: true, kind: 'lesson' });
		const gone = [...before].filter((p) => !exists(fake, p));
		expect(
			gone.every(
				(p) =>
					p.includes(MAIN) ||
					p === `classCodes/${CODE}` ||
					p.includes('e-lessonA') ||
					p.includes('v-lessonA') ||
					p.includes('f-lessonA'),
			),
		).toBe(true);
		for (const path of [
			`statements/${MAIN}`,
			`statements/${MAIN}-q`,
			`statements/${MAIN}-p`,
			`statements/${MAIN}-r`,
			`evaluations/e-${MAIN}`,
			`votes/v-${MAIN}`,
			`classCodes/${CODE}`,
			`classTables/${MAIN}--1`,
			`classSides/s1--${MAIN}`,
			`classSideLocks/${MAIN}`,
			`classNameClaims/${MAIN}--noa`,
			`classSeatClaims/s1--${MAIN}`,
			`classLanguageFlags/f-${MAIN}`,
			`classRegistrationSeats/${MAIN}--r1`,
			`statementsSubscribe/${TEACHER}--${MAIN}`,
			`statementsSubscribe/s1--${MAIN}`,
			`statementsSubscribe/s1--${MAIN}-q`,
		]) {
			expect(exists(fake, path)).toBe(false);
		}
	});

	it('leaves the class home, the plan, the game and another lesson untouched', async () => {
		const fake = seed();
		const keep = [
			`statements/${HOME}`,
			`statementsSubscribe/${TEACHER}--${HOME}`,
			`classPlans/${PLAN}`,
			`classPlans/${PLAN}/games/${GAME}`,
			`classPlans/${PLAN}/intro/block1`,
			...[...fake.docs.keys()].filter((p) => p.includes(OTHER) || p.includes('654321')),
		];
		const snapshot = keep.map((p) => [p, fake.read(p)]);
		await run(fake, TEACHER, lesson());
		for (const [path, data] of snapshot) expect(fake.read(path as string)).toEqual(data);
	});

	it('lets a connected registration forget the lesson, and keeps the registration', async () => {
		const fake = seed({
			extraSettings: { classRegistration: { tableAssignmentId: SESSION } },
		});
		fake.seed(`tableAssignments/${SESSION}`, { contextStatementId: MAIN, title: 'Event' });
		await run(fake, TEACHER, lesson());
		expect(fake.read(`tableAssignments/${SESSION}`)).toMatchObject({ title: 'Event' });
		expect(fake.read(`tableAssignments/${SESSION}`)?.contextStatementId).toBeUndefined();
	});

	it('refuses a lesson that is not removed', async () => {
		const fake = seed({ removed: false });
		await expectRefusal(run(fake, TEACHER, lesson()), 'failed-precondition', 'not-removed');
		expect(exists(fake, `statements/${MAIN}`)).toBe(true);
	});

	it.each([
		['live past the first step', { steps: ['a', 'b'], stepIndex: 1, status: 'live' }],
		['paused', { steps: ['a', 'b'], stepIndex: 1, status: 'paused' }],
		['open', { steps: ['a', 'b'], stepIndex: 1, status: 'open' }],
	])('refuses a lesson that is %s, even though it carries the removed flag', async (_n, plan) => {
		const fake = seed({ plan });
		await expectRefusal(run(fake, TEACHER, lesson()), 'failed-precondition', 'lesson-running');
		expect(exists(fake, `statements/${MAIN}-p`)).toBe(true);
	});

	it('refuses a co-teacher (who may remove and restore) and a stranger', async () => {
		const fake = seed();
		fake.seed(`statementsSubscribe/${CO_TEACHER}--${MAIN}`, {
			statementId: MAIN,
			userId: CO_TEACHER,
			role: 'admin',
		});
		await expectRefusal(run(fake, CO_TEACHER, lesson()), 'permission-denied');
		await expectRefusal(run(fake, STRANGER, lesson()), 'permission-denied');
		expect(exists(fake, `statements/${MAIN}`)).toBe(true);
	});

	it('refuses a class home id and a statement that is not a lesson', async () => {
		const fake = seed();
		await expectRefusal(run(fake, TEACHER, lesson(HOME)), 'invalid-argument');
		fake.seed('statements/plain', {
			statementId: 'plain',
			creatorId: TEACHER,
			statementSettings: {},
		});
		await expectRefusal(run(fake, TEACHER, lesson('plain')), 'failed-precondition');
	});

	it('finishes after a delete that stopped half-way, and a repeat after it is done answers deleted', async () => {
		const fake = seed();
		const fs = fake.asFirestore();
		const realBatch = fs.batch.bind(fs);
		let commits = 0;
		fs.batch = (() => {
			const batch = realBatch();
			const commit = batch.commit.bind(batch);
			batch.commit = async () => {
				commits += 1;
				if (commits === 9) throw new Error('boom');

				return commit();
			};

			return batch;
		}) as Firestore['batch'];
		await expect(run(fake, TEACHER, lesson(), fs)).rejects.toThrow('boom');
		// the root is still there: the half-done delete can be found
		expect(exists(fake, `statements/${MAIN}`)).toBe(true);
		// ...and the delete really did get part of the way
		expect(exists(fake, `classCodes/${CODE}`)).toBe(false);
		await run(fake, TEACHER, lesson());
		expect([...fake.docs.keys()].filter((p) => p.includes(MAIN) || p.includes(CODE))).toEqual([]);
		await expect(run(fake, TEACHER, lesson())).resolves.toEqual({ deleted: true, kind: 'lesson' });
	});

	it('stops before the lesson itself when it was reopened while the delete ran', async () => {
		const fake = seed();
		const fs = fake.asFirestore();
		const before = fake.read(`statements/${MAIN}`) as { statementSettings: object };
		fake.seed(`statements/${MAIN}`, {
			...before,
			statementSettings: {
				...before.statementSettings,
				lessonPlan: { steps: ['a'], stepIndex: 1, status: 'live' },
			},
		});
		await expectRefusal(
			import('../deleteRemoved/lessonFootprint').then((m) =>
				m.deleteLesson(fs, fake.read(`statements/${MAIN}`) as never, TEACHER),
			),
			'failed-precondition',
			'lesson-running',
		);
		expect(exists(fake, `statements/${MAIN}`)).toBe(true);
	});
});

describe('classDeleteRemoved: plan and game', () => {
	const planReq = { kind: 'plan' as const, planId: PLAN };
	const gameReq = { kind: 'game' as const, planId: PLAN, gameId: GAME };

	function seedRemovedPlan(): FakeFirestore {
		const fake = new FakeFirestore();
		fake.seed(`classPlans/${PLAN}`, { planId: PLAN, ownerUid: TEACHER, removedAt: REMOVED_AT });
		fake.seed(`classPlans/${PLAN}/games/${GAME}`, {
			gameId: GAME,
			planId: PLAN,
			ownerUid: TEACHER,
			removedAt: REMOVED_AT,
		});
		fake.seed(`classPlans/${PLAN}/games/game2`, {
			gameId: 'game2',
			planId: PLAN,
			ownerUid: TEACHER,
		});
		fake.seed(`classPlans/${PLAN}/intro/block1`, { text: 'intro' });
		fake.seed(`classPlans/${PLAN}/games/${GAME}/notes/n1`, { text: 'deep' });
		fake.seed('classPlans/plan2', { planId: 'plan2', ownerUid: TEACHER });

		return fake;
	}

	it('deletes a removed plan with its games, intro blocks and every other subcollection', async () => {
		const fake = seedRemovedPlan();
		await expect(run(fake, TEACHER, planReq)).resolves.toEqual({ deleted: true, kind: 'plan' });
		expect([...fake.docs.keys()]).toEqual(['classPlans/plan2']);
	});

	it('deletes a removed game and its subcollections, not its plan or sibling games', async () => {
		const fake = seedRemovedPlan();
		await run(fake, TEACHER, gameReq);
		expect(exists(fake, `classPlans/${PLAN}/games/${GAME}`)).toBe(false);
		expect(exists(fake, `classPlans/${PLAN}/games/${GAME}/notes/n1`)).toBe(false);
		expect(exists(fake, `classPlans/${PLAN}/games/game2`)).toBe(true);
		expect(exists(fake, `classPlans/${PLAN}`)).toBe(true);
	});

	it('refuses a plan or game that still has lessons', async () => {
		const fake = seedRemovedPlan();
		seedLesson(fake, MAIN, CODE, { removed: true });
		await expectRefusal(run(fake, TEACHER, planReq), 'failed-precondition', 'has-lessons');
		await expectRefusal(run(fake, TEACHER, gameReq), 'failed-precondition', 'has-lessons');
		expect(exists(fake, `classPlans/${PLAN}`)).toBe(true);
		expect(exists(fake, `classPlans/${PLAN}/games/${GAME}`)).toBe(true);
		await run(fake, TEACHER, lesson());
		await expect(run(fake, TEACHER, planReq)).resolves.toMatchObject({ deleted: true });
	});

	it('refuses a plan or game that is not removed, and one that is not yours', async () => {
		const fake = seedRemovedPlan();
		await expectRefusal(
			run(fake, TEACHER, { kind: 'plan', planId: 'plan2' }),
			'failed-precondition',
			'not-removed',
		);
		await expectRefusal(run(fake, STRANGER, planReq), 'permission-denied');
		await expectRefusal(run(fake, STRANGER, gameReq), 'permission-denied');
		await expectRefusal(
			run(fake, TEACHER, { kind: 'game', planId: PLAN, gameId: 'game2' }),
			'failed-precondition',
			'not-removed',
		);
	});

	it('answers deleted for one that is already gone, and refuses a bad request', async () => {
		const fake = new FakeFirestore();
		await expect(run(fake, TEACHER, planReq)).resolves.toMatchObject({ deleted: true });
		await expectRefusal(run(fake, TEACHER, { kind: 'plan', planId: '' }), 'invalid-argument');
		await expectRefusal(run(fake, TEACHER, { kind: 'nope' } as never), 'invalid-argument');
	});
});
