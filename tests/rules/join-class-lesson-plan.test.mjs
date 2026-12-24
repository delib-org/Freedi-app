import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
	collection,
	deleteDoc,
	deleteField,
	doc,
	getDoc,
	getDocs,
	query,
	setDoc,
	updateDoc,
	where,
	writeBatch,
} from 'firebase/firestore';
import { makeEnv, seed } from './helpers.mjs';

/**
 * join-class lesson plans, games and lessons under homes
 * (IA docs/ia/join-class-lesson-plan.md 9.3):
 *  - classPlans/{planId} and classPlans/{planId}/games/{gameId}: owner-scoped.
 *  - a lesson lives under a class/teacher HOME (secret group). Students reach the
 *    lesson by its code and read and write in it as before, but cannot get() the home.
 *  - statementsSubscribe judges a lesson's question by the lesson (parents[1]), not
 *    by the home it sits under.
 *  - no client creates a home, or sets/changes classHome / classLesson.
 *  - an old top-level lesson is unchanged for students and its teacher.
 */
describe('join-class lesson plans and homes', () => {
	let env;

	const OWNER = 'u-teacher';
	const CO = 'u-co-teacher';
	const OTHER = 'u-other-teacher';
	const STUDENT = 'u-student';
	const PLAN = 'plan-1';
	const GAME = 'game-1';
	const HOME = 'jcClass_class-92';
	const LESSON = 'lesson-1';
	const Q = 'q-guiding';
	const CH = 'q-challenge';
	const OLD = 'old-lesson';
	const OLD_Q = 'old-q';
	const CODE = '424242';
	const T0 = 1_800_000_000_000;

	const plan = (planId = PLAN, ownerUid = OWNER) => ({
		planId,
		title: 'Bullying',
		ownerUid,
		createdAt: T0,
		lastUpdate: T0,
	});
	const game = (gameId = GAME, ownerUid = OWNER, planId = PLAN) => ({
		gameId,
		planId,
		ownerUid,
		title: 'Report or keep quiet?',
		order: 0,
		snapshot: { questions: [], paragraphs: [], introVideos: [], settings: {} },
		createdAt: T0,
		lastUpdate: T0,
	});
	const sub = (uid, statementId, role, extra = {}) => ({
		statementsSubscribeId: `${uid}--${statementId}`,
		userId: uid,
		statementId,
		role,
		lastUpdate: T0,
		createdAt: T0,
		...extra,
	});
	const lessonPlan = { steps: ['waiting', 'opening'], stepIndex: 0, status: 'live', statusAt: T0 };

	const as = (uid) => env.authenticatedContext(uid).firestore();

	before(async () => {
		env = await makeEnv('join-class-lesson-plan');
		await seed(env, async (db) => {
			await setDoc(doc(db, 'classPlans', PLAN), plan());
			await setDoc(doc(db, 'classPlans', PLAN, 'games', GAME), game());
			await setDoc(doc(db, 'classPlans', 'plan-other'), plan('plan-other', OTHER));
			await setDoc(doc(db, 'classPlans', 'plan-cover'), {
				...plan('plan-cover'),
				coverUrl: 'https://example.test/cover.webp',
				coverPath: 'classPlans/plan-cover/cover-ai-1.webp',
				coversDay: '2026-12-22',
				coversToday: 1,
			});

			await setDoc(doc(db, 'statements', HOME), {
				statementId: HOME,
				statement: 'ט׳2',
				statementType: 'group',
				parentId: 'top',
				topParentId: HOME,
				parents: [],
				creatorId: OWNER,
				creator: { uid: OWNER, displayName: 'T' },
				membership: { access: 'secret' },
				statementSettings: { classHome: { kind: 'class', classId: 'class-92' } },
			});
			await setDoc(doc(db, 'statementsSubscribe', `${OWNER}--${HOME}`), sub(OWNER, HOME, 'admin'));
			await setDoc(doc(db, 'statementsSubscribe', `${CO}--${HOME}`), sub(CO, HOME, 'admin'));

			await setDoc(doc(db, 'statements', LESSON), {
				accessScope: 'open',
				statementId: LESSON,
				statement: 'Report or keep quiet?',
				statementType: 'question',
				parentId: HOME,
				topParentId: HOME,
				parents: [HOME],
				creatorId: OWNER,
				creator: { uid: OWNER, displayName: 'T' },
				membership: { access: 'openToAll' },
				statementSettings: {
					lessonPlan,
					classCode: CODE,
					classLesson: { planId: PLAN, gameId: GAME, classId: 'class-92', className: 'ט׳2' },
				},
			});
			await setDoc(doc(db, 'statementsSubscribe', `${OWNER}--${LESSON}`), sub(OWNER, LESSON, 'admin'));
			await setDoc(doc(db, 'classCodes', CODE), { mainId: LESSON, createdAt: T0 });
			for (const [id, role] of [
				[Q, 'guiding'],
				[CH, 'challenge'],
			]) {
				await setDoc(doc(db, 'statements', id), {
					statementId: id,
					statement: id,
					statementType: 'question',
					parentId: LESSON,
					topParentId: HOME,
					parents: [HOME, LESSON],
					creatorId: OWNER,
					creator: { uid: OWNER, displayName: 'T' },
					statementSettings: { classRole: role },
				});
			}

			await setDoc(doc(db, 'statements', OLD), {
				statementId: OLD,
				statement: 'An old lesson',
				statementType: 'question',
				parentId: 'top',
				topParentId: OLD,
				parents: [],
				creatorId: OWNER,
				creator: { uid: OWNER, displayName: 'T' },
				membership: { access: 'openToAll' },
				statementSettings: { lessonPlan, classCode: '111111' },
			});
			await setDoc(doc(db, 'statementsSubscribe', `${OWNER}--${OLD}`), sub(OWNER, OLD, 'admin'));
			await setDoc(doc(db, 'statements', OLD_Q), {
				statementId: OLD_Q,
				statement: 'old question',
				statementType: 'question',
				parentId: OLD,
				topParentId: OLD,
				parents: [OLD],
				creatorId: OWNER,
				creator: { uid: OWNER, displayName: 'T' },
				statementSettings: { classRole: 'guiding' },
			});
		});
	});

	after(async () => {
		await env?.cleanup();
	});

	describe('classPlans', () => {
		it('lets the owner create, read, list and rename a plan', async () => {
			const db = as(OWNER);
			await assertSucceeds(setDoc(doc(db, 'classPlans', 'plan-new'), plan('plan-new')));
			await assertSucceeds(getDoc(doc(db, 'classPlans', PLAN)));
			await assertSucceeds(getDocs(query(collection(db, 'classPlans'), where('ownerUid', '==', OWNER))));
			await assertSucceeds(updateDoc(doc(db, 'classPlans', PLAN), { title: 'Cyber', lastUpdate: T0 + 1 }));
		});

		it('refuses a plan id that is a statement id, its own teacher included (server only)', async () => {
			await assertFails(setDoc(doc(as(OTHER), 'classPlans', OLD), plan(OLD, OTHER)));
			await assertFails(setDoc(doc(as(OWNER), 'classPlans', OLD), plan(OLD, OWNER)));
			await assertFails(setDoc(doc(as(OTHER), 'classPlans', LESSON), plan(LESSON, OTHER)));
			await assertSucceeds(setDoc(doc(as(OWNER), 'classPlans', 'fresh-plan-id'), plan('fresh-plan-id')));
		});

		it('refuses another teacher reading, listing, updating; a plan for someone else; every delete', async () => {
			const other = as(OTHER);
			await assertFails(getDoc(doc(other, 'classPlans', PLAN)));
			await assertFails(getDocs(query(collection(other, 'classPlans'), where('ownerUid', '==', OWNER))));
			await assertFails(getDocs(collection(other, 'classPlans')));
			await assertFails(updateDoc(doc(other, 'classPlans', PLAN), { title: 'Hijack' }));
			await assertFails(setDoc(doc(other, 'classPlans', 'plan-x'), plan('plan-x', OWNER)));
			await assertFails(setDoc(doc(other, 'classPlans', 'plan-y'), plan('mismatch', OTHER)));
			await assertFails(setDoc(doc(other, 'classPlans', 'plan-z'), { ...plan('plan-z', OTHER), extra: 1 }));
			await assertFails(updateDoc(doc(as(OWNER), 'classPlans', PLAN), { ownerUid: OTHER }));
			await assertFails(deleteDoc(doc(as(OWNER), 'classPlans', PLAN)));
			await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'classPlans', PLAN)));
		});
	});

	describe('removing and restoring (join-class-remove-lessons.md)', () => {
		it('lets the owner remove a plan with a ms number and restore it by deleting the field', async () => {
			const db = as(OWNER);
			const ref = doc(db, 'classPlans', PLAN);
			await assertSucceeds(updateDoc(ref, { removedAt: T0 + 5, lastUpdate: T0 + 5 }));
			await assertSucceeds(updateDoc(ref, { removedAt: deleteField(), lastUpdate: T0 + 6 }));
		});

		it('refuses a removedAt that is not a number, on a plan and on a game', async () => {
			const db = as(OWNER);
			await assertFails(updateDoc(doc(db, 'classPlans', PLAN), { removedAt: 'yesterday' }));
			await assertFails(updateDoc(doc(db, 'classPlans', PLAN, 'games', GAME), { removedAt: true }));
		});

		it('lets the owner remove and restore a game, and refuses another teacher', async () => {
			const ref = doc(as(OWNER), 'classPlans', PLAN, 'games', GAME);
			await assertSucceeds(updateDoc(ref, { removedAt: T0 + 5, lastUpdate: T0 + 5 }));
			await assertSucceeds(updateDoc(ref, { removedAt: deleteField(), lastUpdate: T0 + 6 }));
			await assertFails(updateDoc(doc(as(OTHER), 'classPlans', PLAN), { removedAt: T0 + 7 }));
			await assertFails(
				updateDoc(doc(as(OTHER), 'classPlans', PLAN, 'games', GAME), { removedAt: T0 + 7 }),
			);
		});
	});

	describe('classPlans: the AI cover is the server\'s', () => {
		it('lets the owner rename and archive a plan that has a picture', async () => {
			const ref = doc(as(OWNER), 'classPlans', 'plan-cover');
			await assertSucceeds(updateDoc(ref, { title: 'Renamed', lastUpdate: T0 + 2 }));
			await assertSucceeds(updateDoc(ref, { removedAt: T0 + 3, lastUpdate: T0 + 3 }));
		});

		it('refuses a client that sets, changes or removes the picture or its counter', async () => {
			const withCover = doc(as(OWNER), 'classPlans', 'plan-cover');
			await assertFails(updateDoc(withCover, { coverUrl: 'https://evil.test/x.png' }));
			await assertFails(updateDoc(withCover, { coverUrl: deleteField() }));
			await assertFails(updateDoc(withCover, { coverPath: 'classPlans/other/x.webp' }));
			await assertFails(updateDoc(withCover, { coversToday: 0 }));
			await assertFails(updateDoc(withCover, { coversDay: '2020-01-01' }));
			const without = doc(as(OWNER), 'classPlans', PLAN);
			await assertFails(updateDoc(without, { coverUrl: 'https://evil.test/x.png' }));
			await assertFails(updateDoc(without, { coversToday: 0 }));
		});

		it('refuses a client that creates a plan with a picture', async () => {
			await assertFails(
				setDoc(doc(as(OWNER), 'classPlans', 'plan-fresh-cover'), {
					...plan('plan-fresh-cover'),
					coverUrl: 'https://evil.test/x.png',
				}),
			);
		});
	});

	describe('classPlans/{planId}/games', () => {
		it('lets the owner add, read, list and edit games of their plan', async () => {
			const db = as(OWNER);
			await assertSucceeds(setDoc(doc(db, 'classPlans', PLAN, 'games', 'game-2'), game('game-2')));
			await assertSucceeds(getDoc(doc(db, 'classPlans', PLAN, 'games', GAME)));
			await assertSucceeds(
				getDocs(query(collection(db, 'classPlans', PLAN, 'games'), where('ownerUid', '==', OWNER))),
			);
			await assertSucceeds(
				updateDoc(doc(db, 'classPlans', PLAN, 'games', GAME), {
					title: 'Tell or not?',
					snapshot: { questions: [{ key: 'a', text: 'Why?', order: 0 }], paragraphs: [], introVideos: [], settings: {} },
					lastUpdate: T0 + 1,
				}),
			);
		});

		it('refuses a game in another teacher\'s plan, even owned by the caller', async () => {
			const other = as(OTHER);
			await assertFails(setDoc(doc(other, 'classPlans', PLAN, 'games', 'g-x'), game('g-x', OTHER)));
			await assertFails(setDoc(doc(as(OWNER), 'classPlans', 'plan-other', 'games', 'g-y'), game('g-y', OWNER, 'plan-other')));
		});

		it('refuses another teacher reading or editing a game, bad shapes and deletes', async () => {
			const other = as(OTHER);
			await assertFails(getDoc(doc(other, 'classPlans', PLAN, 'games', GAME)));
			await assertFails(getDocs(collection(other, 'classPlans', PLAN, 'games')));
			await assertFails(updateDoc(doc(other, 'classPlans', PLAN, 'games', GAME), { title: 'x' }));
			const owner = as(OWNER);
			await assertFails(setDoc(doc(owner, 'classPlans', PLAN, 'games', 'g-bad'), { ...game('g-bad'), classCode: '1' }));
			await assertFails(setDoc(doc(owner, 'classPlans', PLAN, 'games', 'g-mis'), game('other-id')));
			await assertFails(updateDoc(doc(owner, 'classPlans', PLAN, 'games', GAME), { ownerUid: OTHER }));
			await assertFails(deleteDoc(doc(owner, 'classPlans', PLAN, 'games', GAME)));
		});
	});

	describe('a student with the code', () => {
		it('reads the lesson, its questions and the list of them (the code resolves through classResolveCode)', async () => {
			const db = as(STUDENT);
			// Audit S9: students resolve codes through the rate-limited callable, never a get.
			await assertFails(getDoc(doc(db, 'classCodes', CODE)));
			await assertSucceeds(getDoc(doc(db, 'statements', LESSON)));
			await assertSucceeds(getDoc(doc(db, 'statements', Q)));
			const scope = where('accessScope', 'in', ['open', LESSON]);
			await assertSucceeds(getDocs(query(collection(db, 'statements'), where('parentId', '==', LESSON), scope)));
			await assertSucceeds(
				getDocs(query(collection(db, 'statements'), where('parents', 'array-contains', LESSON), scope)),
			);
		});

		it('cannot get the home, signed in or not', async () => {
			await assertFails(getDoc(doc(as(STUDENT), 'statements', HOME)));
			await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'statements', HOME)));
		});

		it('subscribes to the lesson and to its questions (judged by the lesson), never to the home', async () => {
			const db = as(STUDENT);
			await assertSucceeds(
				setDoc(doc(db, 'statementsSubscribe', `${STUDENT}--${LESSON}`), sub(STUDENT, LESSON, 'member', { openedInClass: T0 })),
			);
			await assertSucceeds(
				setDoc(doc(db, 'statementsSubscribe', `${STUDENT}--${Q}`), sub(STUDENT, Q, 'member')),
			);
			await assertFails(
				setDoc(doc(db, 'statementsSubscribe', `${STUDENT}--${HOME}`), sub(STUDENT, HOME, 'member')),
			);
			// The side goes to the private classSides doc, the subscription gets only the flag.
			const batch = writeBatch(db);
			batch.set(doc(db, 'classSides', `${STUDENT}--${LESSON}`), {
				userId: STUDENT,
				mainId: LESSON,
				side: 70,
				camp: 'b',
				lastUpdate: T0,
			});
			batch.update(doc(db, 'statementsSubscribe', `${STUDENT}--${LESSON}`), { sidePickedAt: T0 });
			await assertSucceeds(batch.commit());
		});

		// Class pen test M-5: what sits under a lesson's question is written by
		// the server (classPostProposal, the table step callables), or by a
		// teacher; no join-class client writes an answer there since 2026-11-19.
		it('cannot write an answer under a guiding question from a client (class pen test M-5)', async () => {
			await assertFails(
				setDoc(doc(as(STUDENT), 'statements', 'ans-1'), {
					statementId: 'ans-1',
					statement: 'my answer',
					statementType: 'option',
					parentId: Q,
					topParentId: HOME,
					parents: [HOME, LESSON, Q],
					creatorId: STUDENT,
					creator: { uid: STUDENT, displayName: 'S', isAnonymous: true },
					createdAt: T0,
					lastUpdate: T0,
					consensus: 0,
				}),
			);
		});

		it('still cannot post a proposal directly (classPostProposal only)', async () => {
			await assertFails(
				setDoc(doc(as(STUDENT), 'statements', 'prop-1'), {
					statementId: 'prop-1',
					statement: 'my proposal',
					statementType: 'option',
					parentId: CH,
					topParentId: HOME,
					parents: [HOME, LESSON, CH],
					creatorId: STUDENT,
					creator: { uid: STUDENT, displayName: 'S' },
				}),
			);
		});
	});

	describe('homes and lesson links are server-only', () => {
		it('refuses a client creating a home id or a statement carrying classHome / classLesson', async () => {
			const db = as(OTHER);
			const base = (id, settings = {}) => ({
				statementId: id,
				statement: 'x',
				statementType: 'group',
				parentId: 'top',
				topParentId: id,
				creatorId: OTHER,
				creator: { uid: OTHER, displayName: 'O' },
				statementSettings: settings,
			});
			await assertFails(setDoc(doc(db, 'statements', `jcTeacher_${OWNER}`), base(`jcTeacher_${OWNER}`)));
			await assertFails(setDoc(doc(db, 'statements', 'jcClass_x'), base('jcClass_x')));
			await assertFails(setDoc(doc(db, 'statements', 's-home'), base('s-home', { classHome: { kind: 'teacher', uid: OTHER } })));
			await assertFails(
				setDoc(doc(db, 'statements', 's-lesson'), base('s-lesson', { classLesson: { planId: 'p', gameId: 'g', className: '' } })),
			);
			// Class pen test M-5 [X8]: a lesson plan is a lesson, and lessons come from classStartLesson.
			await assertFails(setDoc(doc(db, 'statements', 's-plain'), base('s-plain', { lessonPlan })));
		});

		it('refuses even the teacher changing classHome or classLesson', async () => {
			await assertFails(
				updateDoc(doc(as(OWNER), 'statements', HOME), { 'statementSettings.classHome.classId': 'other' }),
			);
			await assertFails(
				updateDoc(doc(as(OWNER), 'statements', LESSON), { 'statementSettings.classLesson.gameId': 'other' }),
			);
		});
	});

	describe('teachers', () => {
		it('the class\'s teachers get the home; another teacher does not', async () => {
			await assertSucceeds(getDoc(doc(as(OWNER), 'statements', HOME)));
			await assertSucceeds(getDoc(doc(as(CO), 'statements', HOME)));
			await assertFails(getDoc(doc(as(OTHER), 'statements', HOME)));
		});

		it('the owner and a co-teacher (admin of the home only) run the lesson', async () => {
			await assertSucceeds(
				updateDoc(doc(as(OWNER), 'statements', LESSON), { 'statementSettings.lessonPlan.stepIndex': 1 }),
			);
			await assertSucceeds(
				updateDoc(doc(as(CO), 'statements', LESSON), { 'statementSettings.lessonPlan.stepIndex': 0 }),
			);
			await assertFails(
				updateDoc(doc(as(OTHER), 'statements', LESSON), { 'statementSettings.lessonPlan.stepIndex': 2 }),
			);
		});

		it('no teacher edits the home itself (server only); a timestamp bump still passes', async () => {
			await assertFails(updateDoc(doc(as(OWNER), 'statements', HOME), { statement: 'ט׳2 (2026)' }));
			await assertFails(deleteDoc(doc(as(OWNER), 'statements', HOME)));
			await assertSucceeds(updateDoc(doc(as(OWNER), 'statements', HOME), { lastChildUpdate: T0 + 9 }));
			await assertFails(updateDoc(doc(as(OWNER), 'statements', HOME), { lastChildUpdate: 'soon' }));
			await assertFails(updateDoc(doc(as(OWNER), 'statements', HOME), { lastUpdate: null }));
		});
	});

	describe('a creator removed from the class keeps no power over its home', () => {
		const REMOVED = 'u-removed-creator';
		const HOME2 = 'jcClass_class-77';
		const L2 = 'lesson-77';

		before(async () => {
			await seed(env, async (db) => {
				await setDoc(doc(db, 'statements', HOME2), {
					statementId: HOME2,
					statement: 'ז׳1',
					statementType: 'group',
					parentId: 'top',
					topParentId: HOME2,
					parents: [],
					creatorId: REMOVED,
					creator: { uid: REMOVED, displayName: 'R' },
					membership: { access: 'secret' },
					statementSettings: { classHome: { kind: 'class', classId: 'class-77' } },
				});
				// the server already revoked REMOVED; CO is the class's current teacher
				await setDoc(doc(db, 'statementsSubscribe', `${CO}--${HOME2}`), sub(CO, HOME2, 'admin'));
				await setDoc(doc(db, 'statements', L2), {
					statementId: L2,
					statement: 'a lesson',
					statementType: 'question',
					parentId: HOME2,
					topParentId: HOME2,
					parents: [HOME2],
					creatorId: CO,
					creator: { uid: CO, displayName: 'C' },
					membership: { access: 'openToAll' },
					statementSettings: { lessonPlan, classCode: '777777' },
				});
			});
		});

		it('cannot re-subscribe to the home as admin or statement-creator', async () => {
			const db = as(REMOVED);
			const ref = doc(db, 'statementsSubscribe', `${REMOVED}--${HOME2}`);
			await assertFails(setDoc(ref, sub(REMOVED, HOME2, 'admin')));
			await assertFails(setDoc(ref, sub(REMOVED, HOME2, 'statement-creator')));
		});

		it('cannot update or delete the home, nor read it', async () => {
			const db = as(REMOVED);
			await assertFails(updateDoc(doc(db, 'statements', HOME2), { parentId: 'elsewhere' }));
			await assertFails(updateDoc(doc(db, 'statements', HOME2), { statement: 'mine' }));
			await assertFails(deleteDoc(doc(db, 'statements', HOME2)));
			await assertFails(getDoc(doc(db, 'statements', HOME2)));
		});

		it('cannot touch a current teacher\'s home subscription; nobody raises a role there', async () => {
			await assertFails(deleteDoc(doc(as(REMOVED), 'statementsSubscribe', `${CO}--${HOME2}`)));
			await assertFails(
				updateDoc(doc(as(REMOVED), 'statementsSubscribe', `${CO}--${HOME2}`), { role: 'banned' }),
			);
			await assertFails(
				updateDoc(doc(as(CO), 'statementsSubscribe', `${CO}--${HOME2}`), { role: 'statement-creator' }),
			);
		});

		it('the current teacher reads the home and the lesson, and keeps their own subscription', async () => {
			const db = as(CO);
			await assertSucceeds(getDoc(doc(db, 'statements', HOME2)));
			await assertSucceeds(getDoc(doc(db, 'statements', L2)));
			await assertSucceeds(
				updateDoc(doc(db, 'statementsSubscribe', `${CO}--${HOME2}`), { isBookmarked: true }),
			);
			await assertSucceeds(
				updateDoc(doc(db, 'statements', L2), { 'statementSettings.lessonPlan.stepIndex': 1 }),
			);
		});

		it('students are unaffected: read and join the lesson, never the home', async () => {
			const db = as(STUDENT);
			await assertSucceeds(getDoc(doc(db, 'statements', L2)));
			await assertSucceeds(
				setDoc(doc(db, 'statementsSubscribe', `${STUDENT}--${L2}`), sub(STUDENT, L2, 'member')),
			);
			await assertFails(getDoc(doc(db, 'statements', HOME2)));
		});
	});

	describe('subscription identity on a home and a lesson', () => {
		// The generic identity rules live in subscription-identity.test.mjs; these
		// pin them on the join-class shapes, where a forged doc would mean admin of
		// a home (every lesson in the class) or of a running lesson.
		const FORGER = 'u-forger';
		const FORGER_OWN = 'forger-own';
		const STUDENT_OWN = 'student-own';
		const ownStatement = (id, uid) => ({
			statementId: id,
			statement: id,
			statementType: 'question',
			parentId: 'top',
			topParentId: id,
			parents: [],
			creatorId: uid,
			creator: { uid, displayName: 'X' },
			membership: { access: 'openToAll' },
		});

		before(async () => {
			await seed(env, async (db) => {
				await setDoc(doc(db, 'statements', FORGER_OWN), ownStatement(FORGER_OWN, FORGER));
				await setDoc(doc(db, 'statements', STUDENT_OWN), ownStatement(STUDENT_OWN, STUDENT));
			});
		});

		it('way A: refuses a home id holding the fields of a statement the writer owns', async () => {
			await assertFails(
				setDoc(doc(as(FORGER), 'statementsSubscribe', `${FORGER}--${HOME}`), {
					...sub(FORGER, FORGER_OWN, 'admin'),
					statementsSubscribeId: `${FORGER}--${HOME}`,
				}),
			);
		});

		it('way A on a lesson: a student cannot make their lesson doc admin via their own statement', async () => {
			await assertFails(
				setDoc(doc(as(STUDENT), 'statementsSubscribe', `${STUDENT}--${LESSON}`), {
					...sub(STUDENT, STUDENT_OWN, 'admin'),
					statementsSubscribeId: `${STUDENT}--${LESSON}`,
				}),
			);
		});
	});

	describe('an old top-level lesson is unchanged', () => {
		it('students read it, its question, and subscribe to both', async () => {
			const db = as(STUDENT);
			await assertSucceeds(getDoc(doc(db, 'statements', OLD)));
			await assertSucceeds(getDoc(doc(db, 'statements', OLD_Q)));
			await assertSucceeds(setDoc(doc(db, 'statementsSubscribe', `${STUDENT}--${OLD}`), sub(STUDENT, OLD, 'member')));
			await assertSucceeds(setDoc(doc(db, 'statementsSubscribe', `${STUDENT}--${OLD_Q}`), sub(STUDENT, OLD_Q, 'member')));
		});

		it('its teacher runs it; another teacher cannot', async () => {
			await assertSucceeds(
				updateDoc(doc(as(OWNER), 'statements', OLD), { 'statementSettings.lessonPlan.stepIndex': 1 }),
			);
			await assertFails(
				updateDoc(doc(as(OTHER), 'statements', OLD), { 'statementSettings.lessonPlan.stepIndex': 2 }),
			);
		});
	});
});
