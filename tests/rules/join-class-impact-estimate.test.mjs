import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
	collection,
	deleteDoc,
	doc,
	getDoc,
	getDocs,
	query,
	setDoc,
	updateDoc,
	where,
} from 'firebase/firestore';
import { makeEnv, seed } from './helpers.mjs';

/**
 * join-class impact estimates (docs/ia/join-class-impact-estimate.md §4):
 *  - impactEstimates/{proposalId} is written by the server only;
 *  - the author always reads their own; the lesson's teacher reads every one
 *    (she alone learns of a `failed` one); a classmate reads only a `ready` one,
 *    and only while the lesson has the feature AND "the class sees it" on;
 *  - the three queries the phone runs are allowed as written, and no wider one;
 *  - history and the missing-mechanisms log are closed to every client;
 *  - the lesson setting is saved by the lesson's teacher and nobody else.
 */
describe('join-class impact estimate rules', () => {
	let env;

	const TEACHER = 'u-teacher';
	const CO_TEACHER = 'u-co-teacher';
	const OTHER_TEACHER = 'u-other-teacher';
	const AUTHOR = 'u-author';
	const MATE = 'u-mate';
	const BANNED = 'u-banned';
	const OUTSIDER = 'u-outsider';
	const HOME = 'jcClass_ie-class';
	const SHOWN = 'lesson-shown'; // feature on, the class sees the estimates
	const QUIET = 'lesson-quiet'; // feature on, author and teacher only
	const OFF = 'lesson-off'; // feature off (the class switch was left on)
	const OTHER = 'lesson-other';
	const T0 = 1_800_000_000_000;
	const ESTIMATES = 'impactEstimates';

	const as = (uid) => env.authenticatedContext(uid).firestore();
	const signedOut = () => env.unauthenticatedContext().firestore();

	const sub = (uid, statementId, role) => ({
		statementsSubscribeId: `${uid}--${statementId}`,
		userId: uid,
		statementId,
		role,
		lastUpdate: T0,
		createdAt: T0,
	});

	const lesson = (id, impactEstimate) => ({
		accessScope: 'open',
		statementId: id,
		statement: 'How do we lower the cost of living?',
		statementType: 'question',
		parentId: HOME,
		topParentId: HOME,
		parents: [HOME],
		creatorId: TEACHER,
		creator: { uid: TEACHER, displayName: 'T' },
		membership: { access: 'openToAll' },
		statementSettings: {
			lessonPlan: { steps: ['proposals'], stepIndex: 0, status: 'live', statusAt: T0 },
			...(impactEstimate ? { impactEstimate } : {}),
		},
		createdAt: T0,
		lastUpdate: T0,
	});

	const estimate = (proposalId, mainId, status, authorId = AUTHOR) => ({
		proposalId,
		mainId,
		authorId,
		status,
		textKey: 'abcd1234',
		createdAt: T0,
		lastUpdate: T0,
		...(status === 'ready' ? { kind: 'model', linePersonal: 'saves about 100 to 705', lineCollective: 'x' } : {}),
	});

	const inLesson = (db, mainId, ...filters) =>
		getDocs(query(collection(db, ESTIMATES), where('mainId', '==', mainId), ...filters));

	before(async () => {
		env = await makeEnv('join-class-impact-estimate');
		await seed(env, async (db) => {
			await setDoc(doc(db, 'statements', HOME), {
				statementId: HOME,
				statement: 'Class 9-2',
				statementType: 'group',
				parentId: 'top',
				topParentId: HOME,
				parents: [],
				creatorId: TEACHER,
				creator: { uid: TEACHER, displayName: 'T' },
				membership: { access: 'secret' },
				statementSettings: { classHome: { kind: 'class', classId: 'ie-class' } },
			});
			await setDoc(doc(db, 'statementsSubscribe', `${TEACHER}--${HOME}`), sub(TEACHER, HOME, 'admin'));
			await setDoc(doc(db, 'statementsSubscribe', `${CO_TEACHER}--${HOME}`), sub(CO_TEACHER, HOME, 'admin'));

			await setDoc(doc(db, 'statements', SHOWN), lesson(SHOWN, { enabled: true, packId: 'cost-of-living', showToClassmates: true }));
			await setDoc(doc(db, 'statements', QUIET), lesson(QUIET, { enabled: true, packId: null, showToClassmates: false }));
			await setDoc(doc(db, 'statements', OFF), lesson(OFF, { enabled: false, showToClassmates: true }));
			await setDoc(doc(db, 'statements', OTHER), { ...lesson(OTHER), creatorId: OTHER_TEACHER, parentId: 'top', topParentId: OTHER, parents: [] });
			await setDoc(doc(db, 'statementsSubscribe', `${OTHER_TEACHER}--${OTHER}`), sub(OTHER_TEACHER, OTHER, 'admin'));
			for (const mainId of [SHOWN, QUIET, OFF]) {
				await setDoc(doc(db, 'statementsSubscribe', `${TEACHER}--${mainId}`), sub(TEACHER, mainId, 'admin'));
				await setDoc(doc(db, 'statementsSubscribe', `${AUTHOR}--${mainId}`), sub(AUTHOR, mainId, 'member'));
				await setDoc(doc(db, 'statementsSubscribe', `${MATE}--${mainId}`), sub(MATE, mainId, 'member'));
				await setDoc(doc(db, 'statementsSubscribe', `${BANNED}--${mainId}`), sub(BANNED, mainId, 'banned'));
				await setDoc(doc(db, ESTIMATES, `${mainId}-ready`), estimate(`${mainId}-ready`, mainId, 'ready'));
			}
			await setDoc(doc(db, ESTIMATES, 'shown-pending'), estimate('shown-pending', SHOWN, 'pending'));
			await setDoc(doc(db, ESTIMATES, 'shown-failed'), estimate('shown-failed', SHOWN, 'failed'));
			await setDoc(doc(db, ESTIMATES, 'shown-mate'), estimate('shown-mate', SHOWN, 'ready', MATE));
			await setDoc(doc(db, ESTIMATES, `${SHOWN}-ready`, 'history', String(T0 - 1)), estimate(`${SHOWN}-ready`, SHOWN, 'ready'));
			await setDoc(doc(db, 'impactModelGaps', 'gap-1'), {
				text: 'cancel VAT on food',
				mainId: SHOWN,
				lessonTitle: 'L',
				packId: 'cost-of-living',
				cardId: null,
				createdAt: T0,
				expiresAt: T0 + 1000,
			});
		});
	});

	after(async () => {
		await env?.cleanup();
	});

	describe('the author', () => {
		it('reads their own estimate in every status, by id', async () => {
			for (const id of [`${SHOWN}-ready`, 'shown-pending', 'shown-failed', `${QUIET}-ready`, `${OFF}-ready`]) {
				await assertSucceeds(getDoc(doc(as(AUTHOR), ESTIMATES, id)));
			}
		});

		it('lists their own estimates of a lesson, whatever the class switch says', async () => {
			for (const mainId of [SHOWN, QUIET, OFF]) {
				await assertSucceeds(inLesson(as(AUTHOR), mainId, where('authorId', '==', AUTHOR)));
			}
		});

		it('cannot list the whole lesson, or a classmate’s estimates by their uid', async () => {
			await assertFails(inLesson(as(AUTHOR), QUIET));
			await assertFails(inLesson(as(AUTHOR), SHOWN));
			await assertFails(inLesson(as(AUTHOR), QUIET, where('authorId', '==', MATE)));
		});

		it('gets a clean "missing" for a proposal that has no estimate', async () => {
			await assertSucceeds(getDoc(doc(as(AUTHOR), ESTIMATES, 'no-such-proposal')));
			await assertFails(getDoc(doc(signedOut(), ESTIMATES, 'no-such-proposal')));
		});
	});

	describe('the teacher', () => {
		it('reads every estimate of her lesson, failed ones included, by id and by list', async () => {
			for (const id of [`${SHOWN}-ready`, 'shown-pending', 'shown-failed', `${QUIET}-ready`, `${OFF}-ready`]) {
				await assertSucceeds(getDoc(doc(as(TEACHER), ESTIMATES, id)));
			}
			for (const mainId of [SHOWN, QUIET, OFF]) await assertSucceeds(inLesson(as(TEACHER), mainId));
		});

		it('a co-teacher (admin of the class home only) reads them too', async () => {
			await assertSucceeds(getDoc(doc(as(CO_TEACHER), ESTIMATES, 'shown-failed')));
			await assertSucceeds(inLesson(as(CO_TEACHER), QUIET));
		});

		it('a teacher of another lesson reads nothing', async () => {
			await assertFails(getDoc(doc(as(OTHER_TEACHER), ESTIMATES, `${SHOWN}-ready`)));
			await assertFails(inLesson(as(OTHER_TEACHER), SHOWN));
			await assertFails(inLesson(as(OTHER_TEACHER), SHOWN, where('status', '==', 'ready')));
		});

		it('cannot list estimates without naming her lesson', async () => {
			await assertFails(getDocs(collection(as(TEACHER), ESTIMATES)));
		});
	});

	describe('a classmate', () => {
		it('reads a ready estimate when the class sees them, by id and by the ready list', async () => {
			await assertSucceeds(getDoc(doc(as(MATE), ESTIMATES, `${SHOWN}-ready`)));
			await assertSucceeds(inLesson(as(MATE), SHOWN, where('status', '==', 'ready')));
		});

		it('never reads a pending or failed one, nor the unfiltered list', async () => {
			await assertFails(getDoc(doc(as(MATE), ESTIMATES, 'shown-pending')));
			await assertFails(getDoc(doc(as(MATE), ESTIMATES, 'shown-failed')));
			await assertFails(inLesson(as(MATE), SHOWN));
			await assertFails(inLesson(as(MATE), SHOWN, where('status', '==', 'failed')));
		});

		it('reads nothing when the class switch is off', async () => {
			await assertFails(getDoc(doc(as(MATE), ESTIMATES, `${QUIET}-ready`)));
			await assertFails(inLesson(as(MATE), QUIET, where('status', '==', 'ready')));
		});

		it('reads nothing when the feature is off, even with the class switch left on', async () => {
			await assertFails(getDoc(doc(as(MATE), ESTIMATES, `${OFF}-ready`)));
			await assertFails(inLesson(as(MATE), OFF, where('status', '==', 'ready')));
		});

		it('still reads their own in a lesson where the class does not', async () => {
			await assertSucceeds(inLesson(as(MATE), SHOWN, where('authorId', '==', MATE)));
		});
	});

	describe('everyone else', () => {
		it('a signed-in stranger, a banned student and a signed-out reader read nothing', async () => {
			for (const db of [as(OUTSIDER), as(BANNED), signedOut()]) {
				await assertFails(getDoc(doc(db, ESTIMATES, `${SHOWN}-ready`)));
				await assertFails(inLesson(db, SHOWN, where('status', '==', 'ready')));
			}
		});
	});

	describe('writes', () => {
		it('no client creates, changes or deletes an estimate', async () => {
			for (const uid of [TEACHER, AUTHOR, MATE]) {
				await assertFails(setDoc(doc(as(uid), ESTIMATES, 'p-new'), estimate('p-new', SHOWN, 'pending', uid)));
				await assertFails(updateDoc(doc(as(uid), ESTIMATES, `${SHOWN}-ready`), { linePersonal: 'mine' }));
				await assertFails(updateDoc(doc(as(uid), ESTIMATES, 'shown-failed'), { status: 'pending' }));
				await assertFails(deleteDoc(doc(as(uid), ESTIMATES, `${SHOWN}-ready`)));
			}
		});

		it('history and the missing-mechanisms log are closed to every client', async () => {
			for (const uid of [TEACHER, AUTHOR]) {
				await assertFails(getDoc(doc(as(uid), ESTIMATES, `${SHOWN}-ready`, 'history', String(T0 - 1))));
				await assertFails(getDocs(collection(as(uid), ESTIMATES, `${SHOWN}-ready`, 'history')));
				await assertFails(getDoc(doc(as(uid), 'impactModelGaps', 'gap-1')));
				await assertFails(getDocs(query(collection(as(uid), 'impactModelGaps'), where('mainId', '==', SHOWN))));
				await assertFails(setDoc(doc(as(uid), 'impactModelGaps', 'gap-2'), { text: 'x', mainId: SHOWN }));
			}
		});
	});

	describe('the lesson setting', () => {
		// The console's write: setMainStatementSetting = setDoc(..., { merge: true }).
		const save = (uid, mainId, impactEstimate) =>
			setDoc(
				doc(as(uid), 'statements', mainId),
				{ statementSettings: { impactEstimate }, lastUpdate: T0 + 5 },
				{ merge: true },
			);

		it('the teacher and a co-teacher save it', async () => {
			await assertSucceeds(save(TEACHER, QUIET, { enabled: true, packId: 'cost-of-living', showToClassmates: false }));
			await assertSucceeds(save(CO_TEACHER, QUIET, { enabled: true, packId: null, showToClassmates: false }));
		});

		it('a student, a stranger and another teacher cannot', async () => {
			for (const uid of [AUTHOR, MATE, OUTSIDER, OTHER_TEACHER]) {
				await assertFails(save(uid, QUIET, { showToClassmates: true }));
				await assertFails(save(uid, OFF, { enabled: true }));
			}
		});
	});
});
