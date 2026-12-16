import { deleteRemoved } from '../deleteRemoved/deleteRemoved';
import { setLessonRemoved } from '../fn_classSetLessonRemoved';
import { setLessonStatus } from '../fn_classSetLessonStatus';
import { ClassroomError } from '../classroomErrors';
import { FakeFirestore } from './fakeFirestore';

const MAIN = 'lessonA';
const HOME = 'jcClass_c1';
const TEACHER = 'teacher';
const CO = 'coTeacher';
const REMOVED_AT = 1_800_000_000_000;

type Data = Record<string, unknown>;

function seedLesson(fake: FakeFirestore, settings: Data = {}, top: Data = {}): void {
	fake.seed(`statements/${HOME}`, {
		statementId: HOME,
		parentId: 'top',
		statementSettings: { classHome: { kind: 'class' } },
	});
	fake.seed(`statements/${MAIN}`, {
		statementId: MAIN,
		parentId: HOME,
		topParentId: HOME,
		parents: [HOME],
		statementType: 'question',
		creatorId: TEACHER,
		creator: { uid: TEACHER },
		statementSettings: {
			lessonPlan: { steps: ['waiting', 'opening'], stepIndex: 0, status: 'ended' },
			classLesson: { planId: 'p1', gameId: 'g1', className: 'C', lessonName: 'L' },
			lessonRemovedAt: REMOVED_AT,
			...settings,
		},
		...top,
	});
	fake.seed(`statementsSubscribe/${CO}--${MAIN}`, { statementId: MAIN, userId: CO, role: 'admin' });
	fake.seed(`statementsSubscribe/${TEACHER}--${MAIN}`, {
		statementId: MAIN,
		userId: TEACHER,
		role: 'admin',
	});
}

async function refused(p: Promise<unknown>, code: string, reason?: string): Promise<void> {
	await expect(p).rejects.toBeInstanceOf(ClassroomError);
	await expect(p).rejects.toMatchObject(reason ? { code, reason } : { code });
}

const del = (fake: FakeFirestore, uid = TEACHER) =>
	deleteRemoved(fake.asFirestore(), uid, { kind: 'lesson', mainId: MAIN });
const gone = (fake: FakeFirestore, path: string): boolean => fake.read(path) === undefined;

describe('classDeleteRemoved: who may delete', () => {
	it('refuses a co-teacher who forged the creator map', async () => {
		const fake = new FakeFirestore();
		seedLesson(fake, {}, { creator: { uid: CO } });
		await refused(del(fake, CO), 'permission-denied');
		expect(fake.read(`statements/${MAIN}`)).toBeDefined();
	});

	it('refuses a main-app question with a forged lessonPlan and lessonRemovedAt', async () => {
		const fake = new FakeFirestore();
		fake.seed('statements/q', {
			statementId: 'q',
			parentId: 'top',
			topParentId: 'q',
			creatorId: CO,
			statementSettings: {
				lessonPlan: { steps: ['a'], stepIndex: 0, status: 'ended' },
				lessonRemovedAt: REMOVED_AT,
			},
		});
		await refused(
			deleteRemoved(fake.asFirestore(), CO, { kind: 'lesson', mainId: 'q' }),
			'failed-precondition',
			'not-deletable',
		);
		expect(fake.read('statements/q')).toBeDefined();
	});

	it('refuses an old lesson (no classLesson) that the creator could still remove and restore', async () => {
		const fake = new FakeFirestore();
		seedLesson(fake);
		const main = fake.read(`statements/${MAIN}`) as { statementSettings: Data };
		delete main.statementSettings.classLesson;
		fake.seed(`statements/${MAIN}`, main);
		await refused(del(fake), 'failed-precondition', 'not-deletable');
		expect(fake.read(`statements/${MAIN}`)).toBeDefined();
	});
});

describe('classDeleteRemoved: races', () => {
	it('marks the lesson before anything goes, and refuses restore and reopen while it is set', async () => {
		const fake = new FakeFirestore();
		seedLesson(fake, { lessonDeletingAt: 5 });
		const fs = fake.asFirestore();
		await refused(
			setLessonRemoved(fs, TEACHER, { mainId: MAIN, removed: false }),
			'failed-precondition',
			'being-deleted',
		);
		await refused(
			setLessonStatus(fs, TEACHER, { mainId: MAIN, action: 'reopen' }),
			'failed-precondition',
			'being-deleted',
		);
		expect(
			(fake.read(`statements/${MAIN}`) as { statementSettings: Data }).statementSettings
				.lessonRemovedAt,
		).toBe(REMOVED_AT);
	});

	it('a retry by the creator passes with the flag already set and finishes', async () => {
		const fake = new FakeFirestore();
		seedLesson(fake, { lessonDeletingAt: 5 });
		fake.seed('classCodes/123', { mainId: MAIN });
		await expect(del(fake)).resolves.toEqual({ deleted: true, kind: 'lesson' });
		expect(gone(fake, `statements/${MAIN}`)).toBe(true);
		expect(gone(fake, 'classCodes/123')).toBe(true);
	});

	it('a forged or cleared flag never lets a delete through that the other checks refuse', async () => {
		const fake = new FakeFirestore();
		seedLesson(fake, { lessonDeletingAt: undefined });
		await refused(del(fake, CO), 'permission-denied');
		const live = new FakeFirestore();
		seedLesson(live, {
			lessonDeletingAt: 5,
			lessonPlan: { steps: ['a'], stepIndex: 2, status: 'live' },
		});
		await refused(del(live), 'failed-precondition', 'lesson-running');
	});
});

describe('classDeleteRemoved: old plans', () => {
	it('refuses a plan while a lesson with the same id still exists (an old lesson is its own plan)', async () => {
		const fake = new FakeFirestore();
		seedLesson(fake);
		fake.seed(`classPlans/${MAIN}`, { planId: MAIN, ownerUid: TEACHER, removedAt: REMOVED_AT });
		await refused(
			deleteRemoved(fake.asFirestore(), TEACHER, { kind: 'plan', planId: MAIN }),
			'failed-precondition',
			'has-lessons',
		);
		expect(fake.read(`classPlans/${MAIN}`)).toBeDefined();
	});

	it('refuses to delete a plan or game that is being deleted from starting a lesson', async () => {
		const fake = new FakeFirestore();
		fake.seed('classPlans/p1', { planId: 'p1', ownerUid: TEACHER, deletingAt: 1 });
		const { loadOwnPlan } = await import('../classPlanAccess');
		await refused(
			loadOwnPlan(fake.asFirestore(), TEACHER, 'p1'),
			'failed-precondition',
			'being-deleted',
		);
	});
});

describe('classDeleteRemoved: leftovers', () => {
	function seedWork(fake: FakeFirestore): void {
		seedLesson(fake);
		// answer a0 is already gone; its rating, participant and its reply (no parents) stay
		fake.seed(`statements/${MAIN}-q`, {
			statementId: `${MAIN}-q`,
			parentId: MAIN,
			parents: [HOME, MAIN],
		});
		fake.seed(`statements/${MAIN}-a1`, {
			statementId: `${MAIN}-a1`,
			parentId: `${MAIN}-q`,
			parents: [HOME, MAIN, `${MAIN}-q`],
		});
		fake.seed(`evaluations/e-ghost`, { statementId: `${MAIN}-a0`, parentId: `${MAIN}-q` });
		fake.seed(`statements/${MAIN}-a0r`, { statementId: `${MAIN}-a0r`, parentId: `${MAIN}-a0` });
		fake.seed(`evaluations/e-reply`, { statementId: `${MAIN}-a0r`, parentId: `${MAIN}-a0` });
		fake.seed(`evaluationParticipants/u--${MAIN}-q`, { parentId: `${MAIN}-q`, userId: 'u' });
		fake.seed(`answerNoticeState/${MAIN}-a1`, { x: 1 });
		fake.seed(`evaluations/e-other`, { statementId: 'other-a', parentId: 'other-q' });
		fake.seed(`evaluationParticipants/u--other-q`, { parentId: 'other-q', userId: 'u' });
	}

	it('removes ratings and replies of an answer that is already gone, and who took part', async () => {
		const fake = new FakeFirestore();
		seedWork(fake);
		await del(fake);
		for (const p of [
			'evaluations/e-ghost',
			'evaluations/e-reply',
			`statements/${MAIN}-a0r`,
			`evaluationParticipants/u--${MAIN}-q`,
			`answerNoticeState/${MAIN}-a1`,
			`statements/${MAIN}-a1`,
			`statements/${MAIN}`,
		]) {
			expect([p, gone(fake, p)]).toEqual([p, true]);
		}
		expect(fake.read('evaluations/e-other')).toBeDefined();
		expect(fake.read('evaluationParticipants/u--other-q')).toBeDefined();
		expect(fake.read(`statements/${HOME}`)).toBeDefined();
	});

	it('sweeps what a student wrote after the root was deleted', async () => {
		const fake = new FakeFirestore();
		seedWork(fake);
		const hook = fake as unknown as {
			write: (path: string, op: string, data?: Data) => void;
		};
		const realWrite = hook.write.bind(fake);
		let wrote = false;
		// A student writes right after the root goes.
		hook.write = (path, op, data) => {
			realWrite(path, op, data);
			if (!wrote && op === 'delete' && path === `statements/${MAIN}`) {
				wrote = true;
				fake.seed('statements/late', {
					statementId: 'late',
					parentId: `${MAIN}-q`,
					parents: [HOME, MAIN],
				});
				fake.seed('evaluations/late-e', { statementId: 'late', parentId: `${MAIN}-q` });
			}
		};
		await del(fake);
		expect(wrote).toBe(true);
		expect(gone(fake, 'statements/late')).toBe(true);
		expect(gone(fake, 'evaluations/late-e')).toBe(true);
	});
});

describe('classDeleteRemoved: no lesson starts from a plan or game being deleted', () => {
	const NOW = 1_800_000_000_000;
	const actor = { uid: TEACHER, displayName: 'Tal' };
	const startDeps = () => {
		let i = 0;

		return {
			now: () => NOW,
			random: () => 0.25,
			newId: () => `id${++i}`,
			resolveUsers: async (uids: readonly string[]) =>
				uids.map((uid) => ({ uid, displayName: uid })),
			assertApprovedTeacher: async () => undefined,
		};
	};

	async function seedGame(deletingAt: { plan?: number; game?: number }): Promise<FakeFirestore> {
		const fake = new FakeFirestore();
		fake.seed('classPlans/p1', {
			planId: 'p1',
			title: 'P',
			ownerUid: TEACHER,
			createdAt: 1,
			lastUpdate: 1,
			...(deletingAt.plan ? { deletingAt: deletingAt.plan } : {}),
		});
		fake.seed('classPlans/p1/games/g1', {
			gameId: 'g1',
			planId: 'p1',
			ownerUid: TEACHER,
			title: 'G',
			order: 0,
			snapshot: {
				questions: [{ key: 'a', text: 'Why?', order: 0, classRole: 'guiding' }],
				paragraphs: [],
				introVideos: [],
				settings: { tableSize: 4 },
			},
			createdAt: 1,
			lastUpdate: 1,
			...(deletingAt.game ? { deletingAt: deletingAt.game } : {}),
		});

		return fake;
	}

	it.each([{ plan: 1 }, { game: 1 }])('refuses a start while %o is being deleted', async (flag) => {
		const { startLesson } = await import('../fn_classStartLesson');
		const fake = await seedGame(flag);
		await refused(
			startLesson(
				fake.asFirestore(),
				actor,
				{ planId: 'p1', gameId: 'g1', classId: null, newMainId: 'new1' },
				startDeps(),
			),
			'failed-precondition',
			'being-deleted',
		);
		expect(fake.read('statements/new1')).toBeUndefined();
	});

	it('refuses when the mark lands between the ownership check and the transaction', async () => {
		const { startLessonUnderHome } = await import('../startLesson');
		const fake = await seedGame({ plan: 1 });
		const fs = fake.asFirestore();
		await refused(
			startLessonUnderHome(
				fs,
				{
					actor,
					target: null,
					newMainId: 'new2',
					title: 'G',
					snapshot: {
						questions: [{ key: 'a', text: 'Why?', order: 0, classRole: 'guiding' }],
						paragraphs: [],
						introVideos: [],
						settings: { tableSize: 4 },
					},
					guardRefs: [fs.collection('classPlans').doc('p1')],
					isRetryOf: () => false,
				},
				startDeps(),
			),
			'failed-precondition',
			'being-deleted',
		);
		expect(fake.read('statements/new2')).toBeUndefined();
	});
});

describe('classDeleteRemoved: a delete that stops half-way can be finished from the same row', () => {
	type Hook = { write: (path: string, op: string, data?: Data) => void };

	it('keeps the root and the creator subscription on a failure, and the repeat leaves nothing', async () => {
		const fake = new FakeFirestore();
		seedLesson(fake);
		fake.seed(`statements/${MAIN}-q`, {
			statementId: `${MAIN}-q`,
			parentId: MAIN,
			parents: [HOME, MAIN],
		});
		fake.seed(`statementsSubscribe/s1--${MAIN}`, { statementId: MAIN, userId: 's1' });
		const hook = fake as unknown as Hook;
		const realWrite = hook.write.bind(fake);
		let failing = true;
		hook.write = (path, op, data) => {
			if (failing && op === 'delete' && path.startsWith('statements/')) throw new Error('timeout');
			realWrite(path, op, data);
		};
		await expect(del(fake)).rejects.toThrow('timeout');
		expect(fake.read(`statements/${MAIN}`)).toBeDefined();
		expect(fake.read(`statementsSubscribe/${TEACHER}--${MAIN}`)).toBeDefined();
		expect(fake.read(`statementsSubscribe/s1--${MAIN}`)).toBeUndefined();
		expect(
			(fake.read(`statements/${MAIN}`) as { statementSettings: Data }).statementSettings
				.lessonDeletingAt,
		).toEqual(expect.any(Number));
		failing = false;
		await del(fake);
		expect([...fake.docs.keys()].filter((p) => p.includes(MAIN))).toEqual([]);
	});

	it('removes the creator subscription left behind by a crash after the root went', async () => {
		const fake = new FakeFirestore();
		fake.seed(`statementsSubscribe/${TEACHER}--${MAIN}`, { statementId: MAIN, userId: TEACHER });
		await expect(del(fake)).resolves.toEqual({ deleted: true, kind: 'lesson' });
		expect(fake.read(`statementsSubscribe/${TEACHER}--${MAIN}`)).toBeUndefined();
	});
});
