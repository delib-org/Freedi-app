import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, deleteField, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { makeEnv, seed } from './helpers.mjs';

/**
 * Trello nByIxR1y: an admin of a lesson (a co-teacher) cannot say from the browser who made
 * it, that it was removed / is being deleted, or that it paused, ended or reopened. The writes
 * the teacher's app does make (steps, projector video, settings) keep working.
 */
describe('join-class: the fields of a lesson only the server writes', () => {
	let env;
	const OWNER = 'u-owner';
	const CO = 'u-co';
	/** A teacher of the class with no subscription on the lesson: the costliest way in. */
	const HOME_ONLY = 'u-home-only';
	const HOME = 'jcClass_c9';
	const STEPS = ['waiting', 'opening', 'vote'];
	const T0 = 1_800_000_000_000;
	/** One lesson per status, plus a removed one, an old top-level one and an old one with no status. */
	const PLANS = {
		live: { status: 'live', statusAt: T0 },
		open: { status: 'open', statusAt: T0, endedAt: T0 },
		paused: { status: 'paused', statusAt: T0, pausedAt: T0 },
		ended: { status: 'ended', statusAt: T0, endedAt: T0 },
		noStatus: {},
		top: { status: 'live', statusAt: T0 },
		removed: { status: 'ended', statusAt: T0, endedAt: T0 },
	};
	const as = (uid) => env.authenticatedContext(uid).firestore();
	const lesson = (id, uid = CO) => doc(as(uid), 'statements', id);
	const planMove = (extra = {}) => ({
		statementSettings: {
			lessonPlan: { steps: STEPS, stepIndex: 1, projectorVideoId: null, ...extra },
		},
		lastUpdate: T0 + 1,
	});

	before(async () => {
		env = await makeEnv('join-class-lesson-server-fields');
	});
	after(async () => {
		await env?.cleanup();
	});
	beforeEach(async () => {
		await env.clearFirestore();
		await seed(env, async (db) => {
			for (const [id, plan] of Object.entries(PLANS)) {
				const isTop = id === 'top';
				await setDoc(doc(db, 'statements', id), {
					statementId: id,
					statement: 'Report or keep quiet?',
					statementType: 'question',
					parentId: isTop ? 'top' : HOME,
					topParentId: isTop ? id : HOME,
					parents: isTop ? [] : [HOME],
					accessScope: 'open',
					creatorId: OWNER,
					creator: { uid: OWNER, displayName: 'Owner' },
					membership: { access: 'openToAll' },
					lastUpdate: T0,
					statementSettings: {
						lessonPlan: { steps: STEPS, stepIndex: 0, ...plan },
						...(isTop ? {} : { classLesson: { planId: 'p', gameId: 'g', classId: 'c9' } }),
						...(id === 'removed' ? { lessonRemovedAt: T0 } : {}),
					},
				});
				for (const uid of [OWNER, CO]) {
					await setDoc(doc(db, 'statementsSubscribe', `${uid}--${id}`), {
						statementsSubscribeId: `${uid}--${id}`,
						userId: uid,
						statementId: id,
						role: 'admin',
					});
				}
			}
			await setDoc(doc(db, 'statements', HOME), {
				statementId: HOME,
				statement: 'Class 9',
				statementType: 'group',
				parentId: 'top',
				topParentId: HOME,
				parents: [],
				creatorId: OWNER,
				creator: { uid: OWNER, displayName: 'Owner' },
				statementSettings: { classHome: { kind: 'class', classId: 'c9' } },
			});
			await setDoc(doc(db, 'statementsSubscribe', `${HOME_ONLY}--${HOME}`), {
				statementsSubscribeId: `${HOME_ONLY}--${HOME}`,
				userId: HOME_ONLY,
				statementId: HOME,
				role: 'admin',
			});
			await setDoc(doc(db, 'statements', 'plain'), {
				statementId: 'plain',
				statement: 'A main-app question',
				statementType: 'question',
				parentId: 'top',
				topParentId: 'plain',
				parents: [],
				accessScope: 'open',
				creatorId: OWNER,
				creator: { uid: OWNER, displayName: 'Owner' },
				statementSettings: { hasChat: true },
			});
			await setDoc(doc(db, 'statementsSubscribe', `${CO}--plain`), {
				statementsSubscribeId: `${CO}--plain`,
				userId: CO,
				statementId: 'plain',
				role: 'admin',
			});
		});
	});

	const setting = (field, value) => ({ [`statementSettings.${field}`]: value });

	for (const id of ['live', 'top']) {
		it(`${id}: a co-teacher does not become the creator`, async () => {
			await assertFails(updateDoc(lesson(id), { creator: { uid: CO, displayName: 'Co' } }));
			await assertFails(updateDoc(lesson(id), { 'creator.uid': CO }));
			await assertFails(updateDoc(lesson(id), { creator: deleteField() }));
			await assertFails(updateDoc(lesson(id), { creatorId: CO }));
		});

		it(`${id}: nobody marks it removed or being deleted`, async () => {
			for (const uid of [CO, OWNER]) {
				await assertFails(updateDoc(lesson(id, uid), setting('lessonRemovedAt', T0)));
				await assertFails(updateDoc(lesson(id, uid), setting('lessonDeletingAt', T0)));
			}
		});

		it(`${id}: nobody pauses or ends it from the browser`, async () => {
			for (const uid of [CO, OWNER]) {
				await assertFails(updateDoc(lesson(id, uid), setting('lessonPlan.status', 'paused')));
				await assertFails(updateDoc(lesson(id, uid), setting('lessonPlan.status', 'ended')));
				await assertFails(updateDoc(lesson(id, uid), setting('lessonPlan.pausedAt', T0)));
				await assertFails(updateDoc(lesson(id, uid), setting('lessonPlan.endedAt', T0)));
			}
		});

		it(`${id}: the plan or the settings cannot be taken away`, async () => {
			await assertFails(updateDoc(lesson(id), setting('lessonPlan', deleteField())));
			await assertFails(updateDoc(lesson(id), setting('lessonPlan', null)));
			await assertFails(updateDoc(lesson(id), { statementSettings: deleteField() }));
			await assertFails(updateDoc(lesson(id), { statementSettings: { hasChat: true } }));
		});
	}

	it('a removed mark is not cleared from the browser', async () => {
		await assertFails(updateDoc(lesson('removed'), setting('lessonRemovedAt', deleteField())));
	});

	it('a paused or ended lesson is not started again from the browser', async () => {
		for (const id of ['paused', 'ended']) {
			await assertFails(updateDoc(lesson(id), setting('lessonPlan.status', 'live')));
			await assertFails(updateDoc(lesson(id), setting('lessonPlan.status', deleteField())));
		}
	});

	it('the teacher moves a step, with and without a stored status', async () => {
		for (const id of ['live', 'top', 'noStatus']) {
			for (const uid of [CO, OWNER]) {
				await assertSucceeds(setDoc(lesson(id, uid), planMove(), { merge: true }));
			}
		}
	});

	it('a teacher of the class home only moves a step too (the rule stays under 1000 expressions)', async () => {
		const move = planMove({ status: 'live', statusAt: T0 + 1 });
		await assertSucceeds(setDoc(lesson('open', HOME_ONLY), move, { merge: true }));
		await assertFails(updateDoc(lesson('live', HOME_ONLY), setting('lessonPlan.status', 'ended')));
	});

	it('the link to the plan stays the server\'s', async () => {
		await assertFails(updateDoc(lesson('live'), setting('classLesson.planId', 'other')));
	});

	it('moving a step of a kept-open lesson makes it live, also from a second, late screen', async () => {
		const move = planMove({ status: 'live', statusAt: T0 + 1 });
		await assertSucceeds(setDoc(lesson('open'), move, { merge: true }));
		const late = planMove({ status: 'live', statusAt: T0 + 2 });
		await assertSucceeds(setDoc(lesson('open', OWNER), late, { merge: true }));
	});

	it('the projector video, the intro videos and the title still change', async () => {
		await assertSucceeds(updateDoc(lesson('live'), setting('lessonPlan.projectorVideoId', 'v1')));
		await assertSucceeds(updateDoc(lesson('live'), setting('introVideos', [])));
		await assertSucceeds(updateDoc(lesson('live'), { statement: 'A new title' }));
	});

	it('saving the whole document back with these fields unchanged passes', async () => {
		const snap = await getDoc(lesson('removed'));
		await assertSucceeds(
			setDoc(lesson('removed'), { ...snap.data(), lastUpdate: T0 + 5 }, { merge: true }),
		);
	});

	it('nobody deletes a lesson from the browser, so nobody makes it again as its creator', async () => {
		for (const id of ['live', 'ended', 'removed', 'top']) {
			for (const uid of [CO, OWNER, HOME_ONLY]) await assertFails(deleteDoc(lesson(id, uid)));
		}
	});

	it('a question of the lesson and a main-app question are still deleted by their admin', async () => {
		await seed(env, (db) =>
			setDoc(doc(db, 'statements', 'q1'), {
				statementId: 'q1',
				statement: 'Why?',
				statementType: 'question',
				parentId: 'live',
				topParentId: HOME,
				parents: [HOME, 'live'],
				accessScope: 'open',
				creatorId: OWNER,
				creator: { uid: OWNER, displayName: 'Owner' },
				statementSettings: { classRole: 'guiding' },
			}),
		);
		await assertSucceeds(deleteDoc(lesson('q1')));
		await assertSucceeds(deleteDoc(lesson('plain')));
	});

	it('a main-app question is not affected', async () => {
		await assertSucceeds(updateDoc(lesson('plain'), setting('hasChat', false)));
		await assertSucceeds(updateDoc(lesson('plain'), { 'creator.displayName': 'New name' }));
	});
});
