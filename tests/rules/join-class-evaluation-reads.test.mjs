import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
	collection,
	doc,
	getCountFromServer,
	getDoc,
	getDocs,
	query,
	setDoc,
	where,
} from 'firebase/firestore';
import { evaluationDoc, makeEnv, seed } from './helpers.mjs';

/**
 * R2 (audit 2026-11-23): who reads a Class lesson's ratings. A rating under a
 * Class lesson (a question with a class role, a question under a class home,
 * a question of an old top-level lesson, or the lesson itself) is read only by
 * its rater, the lesson's teachers and system admins. Every other app keeps
 * "any signed-in session reads any rating".
 *
 * The queries are the ones the apps send:
 *  - join-class userEvaluations.ts (parentId + evaluatorId == me),
 *    c3Data.ts (evaluatorId == me + parentId in chunk),
 *    views/teacher/allProposalsRatings.ts (parentId == challenge);
 *  - main app getEvaluation.ts (parentId [+ evaluatorId]), privacyExportUtils.ts
 *    (parentId), getEvaluation by id;
 *  - Join userEvaluations.ts (parentId + evaluatorId);
 *  - Agora proposals.ts (agoraSessionId); Odyssey evaluations.ts (odysseyGameId);
 *  - admin dashboard queries.ts (updatedAt range, count), system admins.
 */
describe('evaluations: reading Class lesson ratings (R2)', () => {
	let env;
	const TEACHER = 'u-teacher';
	const COTEACHER = 'u-coteacher'; // admin of the class home only
	const S1 = 'u-s1';
	const S2 = 'u-s2';
	const STRANGER = 'u-stranger';
	const SYSADMIN = 'u-sysadmin';

	const HOME = 'jcClass_c1';
	const LESSON = 'lesson-new'; // under a class home
	const CHALLENGE = 'lesson-new-challenge';
	const PROPOSAL = 'proposal-1';
	const GUIDING = 'lesson-new-guiding';
	const ANSWER = 'answer-1';
	const OLD_LESSON = 'lesson-old'; // an old top-level lesson
	const OLD_Q = 'lesson-old-q'; // its question, no class role
	const OLD_OPTION = 'old-option-1';

	const MAIN_TOP = 'main-top'; // the main app's discussion
	const MAIN_Q = 'main-q'; // a question directly under it
	const MAIN_OPTION = 'main-option';
	const MAIN_ROOT_Q = 'main-root-q'; // a top-level question
	const MAIN_ROOT_OPTION = 'main-root-option';

	const plan = { lessonPlan: { steps: ['waiting', 'tables', 'vote'], stepIndex: 1 } };
	const statement = (id, extra = {}) => ({
		statementId: id,
		statement: `statement ${id}`,
		parentId: 'top',
		topParentId: id,
		parents: [],
		statementType: 'question',
		creatorId: TEACHER,
		creator: { uid: TEACHER, displayName: 'Teacher' },
		membership: { access: 'openToAll' },
		...extra,
	});
	const STATEMENTS = {
		[HOME]: statement(HOME, { statementSettings: { classHome: { kind: 'class', classId: 'c1' } } }),
		[LESSON]: statement(LESSON, { parentId: HOME, topParentId: HOME, parents: [HOME], statementSettings: plan }),
		[CHALLENGE]: statement(CHALLENGE, {
			parentId: LESSON,
			topParentId: HOME,
			parents: [HOME, LESSON],
			statementSettings: { classRole: 'challenge' },
		}),
		[GUIDING]: statement(GUIDING, {
			parentId: LESSON,
			topParentId: HOME,
			parents: [HOME, LESSON],
		}),
		[OLD_LESSON]: statement(OLD_LESSON, { statementSettings: plan }),
		[OLD_Q]: statement(OLD_Q, { parentId: OLD_LESSON, topParentId: OLD_LESSON, parents: [OLD_LESSON] }),
		[MAIN_TOP]: statement(MAIN_TOP, { creatorId: 'u-main-host' }),
		[MAIN_Q]: statement(MAIN_Q, {
			parentId: MAIN_TOP,
			topParentId: MAIN_TOP,
			parents: [MAIN_TOP],
			creatorId: 'u-main-host',
		}),
		[MAIN_ROOT_Q]: statement(MAIN_ROOT_Q, { creatorId: 'u-main-host' }),
	};

	const rating = (evaluatorId, statementId, parentId, extra = {}) =>
		evaluationDoc({ evaluatorId, statementId, overrides: { parentId, ...extra } });
	const RATINGS = [
		rating(S1, PROPOSAL, CHALLENGE),
		rating(S2, PROPOSAL, CHALLENGE, { evaluation: -1 }),
		rating(S1, ANSWER, GUIDING),
		rating(S2, ANSWER, GUIDING),
		rating(S1, OLD_OPTION, OLD_Q),
		rating(S2, OLD_OPTION, OLD_Q),
		rating(S1, LESSON + '-direct', LESSON),
		rating(S2, LESSON + '-direct', LESSON),
		rating(S1, MAIN_OPTION, MAIN_Q),
		rating(S2, MAIN_OPTION, MAIN_Q),
		rating(S1, MAIN_ROOT_OPTION, MAIN_ROOT_Q),
		rating(S2, MAIN_ROOT_OPTION, MAIN_ROOT_Q),
		rating(S2, 'ghost-option', 'deleted-question'),
		rating(S2, 'agora-p', 'agora-q', { agoraSessionId: 'session-1' }),
		rating(S2, 'odyssey-o', 'odyssey-q', { odysseyGameId: 'game-1' }),
	];

	const sub = (uid, sid, role) => ({
		statementsSubscribeId: `${uid}--${sid}`,
		userId: uid,
		statementId: sid,
		role,
		user: { uid, displayName: uid },
	});

	before(async () => {
		env = await makeEnv('join-class-evaluation-reads');
		await seed(env, async (db) => {
			for (const [id, data] of Object.entries(STATEMENTS)) {
				await setDoc(doc(db, 'statements', id), data);
			}
			for (const r of RATINGS) {
				await setDoc(doc(db, 'evaluations', r.evaluationId), r);
			}
			for (const [uid, sid, role] of [
				[TEACHER, LESSON, 'admin'],
				[TEACHER, HOME, 'admin'],
				[COTEACHER, HOME, 'admin'],
				[S1, LESSON, 'member'],
				[S2, LESSON, 'member'],
				[S1, OLD_LESSON, 'member'],
				[S2, OLD_LESSON, 'member'],
			]) {
				await setDoc(doc(db, 'statementsSubscribe', `${uid}--${sid}`), sub(uid, sid, role));
			}
			await setDoc(doc(db, 'usersV2', SYSADMIN), { uid: SYSADMIN, systemAdmin: true });
			await setDoc(doc(db, 'usersV2', STRANGER), { uid: STRANGER });
		});
	});

	after(async () => {
		await env?.cleanup();
	});

	const as = (uid) => env.authenticatedContext(uid).firestore();
	const byParent = (db, parentId) =>
		getDocs(query(collection(db, 'evaluations'), where('parentId', '==', parentId)));

	describe('a Class lesson\'s ratings', () => {
		for (const [label, parentId] of [
			['a proposal under the challenge', CHALLENGE],
			['a table answer under a guiding question (no class role, under a home)', GUIDING],
			['an option under an old top-level lesson\'s question', OLD_Q],
			['a rating directly under the lesson', LESSON],
		]) {
			it(`a classmate cannot list ${label}`, async () => {
				await assertFails(byParent(as(S1), parentId));
			});
			it(`a stranger cannot list ${label}`, async () => {
				await assertFails(byParent(as(STRANGER), parentId));
			});
			it(`the signed-out cannot list ${label}`, async () => {
				await assertFails(byParent(env.unauthenticatedContext().firestore(), parentId));
			});
		}

		it('a classmate cannot get another student\'s rating by id', async () => {
			await assertFails(getDoc(doc(as(S1), 'evaluations', `${S2}--${PROPOSAL}`)));
			await assertFails(getDoc(doc(as(S1), 'evaluations', `${S2}--${OLD_OPTION}`)));
		});

		it('a classmate cannot list by statementId (no parentId to judge)', async () => {
			await assertFails(
				getDocs(query(collection(as(S1), 'evaluations'), where('statementId', '==', PROPOSAL))),
			);
		});

		it('a stranger cannot reach class ratings through a forged agoraSessionId filter', async () => {
			const snap = await assertSucceeds(
				getDocs(
					query(collection(as(STRANGER), 'evaluations'), where('agoraSessionId', '==', 'session-x')),
				),
			);
			if (snap.size !== 0) throw new Error('a class rating came back');
		});

		it('the student reads their own ratings (userEvaluations.ts shape)', async () => {
			await assertSucceeds(
				getDocs(
					query(
						collection(as(S1), 'evaluations'),
						where('parentId', '==', CHALLENGE),
						where('evaluatorId', '==', S1),
					),
				),
			);
		});

		it('the student reads their own ratings (c3Data.ts shape)', async () => {
			await assertSucceeds(
				getDocs(
					query(
						collection(as(S1), 'evaluations'),
						where('evaluatorId', '==', S1),
						where('parentId', 'in', [CHALLENGE, GUIDING]),
					),
				),
			);
		});

		it('the student gets their own rating by id', async () => {
			await assertSucceeds(getDoc(doc(as(S1), 'evaluations', `${S1}--${PROPOSAL}`)));
		});

		it('the teacher lists every rating under the challenge (allProposalsRatings.ts)', async () => {
			const snap = await assertSucceeds(byParent(as(TEACHER), CHALLENGE));
			if (snap.size !== 2) throw new Error(`expected 2, got ${snap.size}`);
		});

		it('a co-teacher (admin of the home only) lists them', async () => {
			await assertSucceeds(byParent(as(COTEACHER), CHALLENGE));
			await assertSucceeds(byParent(as(COTEACHER), GUIDING));
		});

		it('the creator of an old lesson lists its question\'s ratings', async () => {
			await assertSucceeds(byParent(as(TEACHER), OLD_Q));
		});

		it('the teacher gets one student\'s rating by id', async () => {
			await assertSucceeds(getDoc(doc(as(TEACHER), 'evaluations', `${S2}--${PROPOSAL}`)));
		});

		it('a system admin lists them', async () => {
			await assertSucceeds(byParent(as(SYSADMIN), CHALLENGE));
		});
	});

	describe('every other app is unchanged', () => {
		it('main app: anyone signed in lists a question\'s ratings (getEvaluation / privacy export)', async () => {
			await assertSucceeds(byParent(as(STRANGER), MAIN_Q));
			await assertSucceeds(byParent(as(STRANGER), MAIN_ROOT_Q));
		});

		it('main app: own ratings under a question (listenToEvaluations)', async () => {
			await assertSucceeds(
				getDocs(
					query(
						collection(as(S1), 'evaluations'),
						where('parentId', '==', MAIN_Q),
						where('evaluatorId', '==', S1),
					),
				),
			);
		});

		it('main app: get another user\'s rating by id', async () => {
			await assertSucceeds(getDoc(doc(as(S1), 'evaluations', `${S2}--${MAIN_OPTION}`)));
		});

		it('a rating whose question was deleted stays readable', async () => {
			await assertSucceeds(byParent(as(STRANGER), 'deleted-question'));
		});

		it('a get of a missing rating is answered', async () => {
			await assertSucceeds(getDoc(doc(as(STRANGER), 'evaluations', 'nobody--nothing')));
		});

		it('Agora: a session\'s ratings by agoraSessionId', async () => {
			const snap = await assertSucceeds(
				getDocs(
					query(collection(as(STRANGER), 'evaluations'), where('agoraSessionId', '==', 'session-1')),
				),
			);
			if (snap.size !== 1) throw new Error(`expected 1, got ${snap.size}`);
		});

		it('Odyssey: a game\'s ratings by odysseyGameId', async () => {
			await assertSucceeds(
				getDocs(query(collection(as(STRANGER), 'evaluations'), where('odysseyGameId', '==', 'game-1'))),
			);
		});

		it('admin dashboard: a system admin lists recent ratings and counts them', async () => {
			await assertSucceeds(
				getDocs(query(collection(as(SYSADMIN), 'evaluations'), where('updatedAt', '>=', 0))),
			);
			await assertSucceeds(getCountFromServer(collection(as(SYSADMIN), 'evaluations')));
		});

		it('an unfiltered scan is refused to anyone else', async () => {
			await assertFails(getDocs(collection(as(STRANGER), 'evaluations')));
		});

		it('the signed-out still read nothing', async () => {
			await assertFails(byParent(env.unauthenticatedContext().firestore(), MAIN_Q));
		});
	});
});
