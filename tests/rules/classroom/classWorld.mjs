import { doc, setDoc } from 'firebase/firestore';
import { makeEnv, seed } from '../helpers.mjs';

/**
 * One Class (join-class) world shared by the tests in this directory, the
 * shape the class pen test of 2026-11-30 attacked
 * (docs: class-wizcol-pentest-2026-11-30, attack ids like [A9c]).
 *
 *   HOME (class home, secret, accessScope = HOME, teacher T admin)
 *   └─ L (live lesson, openToAll, accessScope = 'open')
 *      ├─ CH  challenge question (classRole challenge)
 *      │  ├─ P1  S2's proposal (table 2)
 *      │  └─ PM  S1's proposal the teacher hid (table 1)
 *      └─ GQ  guiding question (table talk)
 *         └─ A2  S2's table answer
 *   └─ LS (live lesson whose own scope is itself: accessScope = LS)
 *   └─ LP (PAUSED lesson) ── CPN challenge (no ballot), GP guiding, PP proposal
 *
 * Students sign in anonymously and hold a member subscription with their
 * table: S1 table 1, S2 table 2, BANNED table 1 (role banned). X is a
 * stranger, T2 another teacher.
 */
export const T = 'u-teacher';
export const T2 = 'u-teacher2';
export const S1 = 'u-s1';
export const S2 = 'u-s2';
export const BANNED = 'u-banned';
export const X = 'u-stranger';
export const HOME = 'jcClass_c1';
export const L = 'lessonA';
export const LS = 'lessonS';
export const CH = 'lessonA-ch';
export const GQ = 'lessonA-gq';
export const P1 = 'prop-s2';
export const PM = 'prop-s1-hidden';
export const A2 = 'ans-s2';
export const LP = 'lessonP';
export const CPN = 'lessonP-ch';
export const GP = 'lessonP-gq';
export const PP = 'propP';
export const TABLE1 = `${L}--1`;
export const TABLE2 = `${L}--2`;
export const STEPS = ['waiting', 'side', 'tables', 'proposals', 'vote', 'summary'];

export const statement = (id, extra = {}) => ({
	statementId: id,
	statement: `text ${id}`,
	parentId: 'top',
	topParentId: id,
	parents: [],
	statementType: 'question',
	creatorId: T,
	creator: { uid: T, displayName: 'Teacher' },
	membership: { access: 'openToAll' },
	accessScope: 'open',
	createdAt: 1,
	lastUpdate: 1,
	consensus: 0,
	...extra,
});

const lesson = (id, plan, scope = 'open') =>
	statement(id, {
		parentId: HOME,
		topParentId: HOME,
		parents: [HOME],
		accessScope: scope,
		statementSettings: { lessonPlan: plan, classLesson: { classId: 'c1' } },
		studentCount: 3,
	});

const question = (id, lessonId, role, extra = {}) => {
	const { membership: _none, ...rest } = statement(id, {
		parentId: lessonId,
		topParentId: HOME,
		parents: [HOME, lessonId],
		statementSettings: { classRole: role },
		...extra,
	});

	return rest;
};

export const option = (id, parentId, uid, name, tableId, extra = {}) => {
	const { membership: _none, ...rest } = statement(id, {
		parentId,
		topParentId: HOME,
		parents: [HOME, L, parentId],
		statementType: 'option',
		creatorId: uid,
		creator: { uid, displayName: name },
		classTable: { tableId, coAuthors: [] },
		evaluation: { sumEvaluations: 2, numberOfEvaluators: 2 },
		...extra,
	});

	return rest;
};

export const sub = (uid, sid, role, extra = {}) => ({
	statementsSubscribeId: `${uid}--${sid}`,
	userId: uid,
	statementId: sid,
	role,
	user: { uid, displayName: uid },
	lastUpdate: 1,
	createdAt: 1,
	...extra,
});

export const STATEMENTS = {
	[HOME]: statement(HOME, {
		accessScope: HOME,
		membership: { access: 'secret' },
		statementSettings: { classHome: { kind: 'class', classId: 'c1' } },
	}),
	[L]: lesson(L, { steps: STEPS, stepIndex: 3, status: 'live' }),
	[LS]: lesson(LS, { steps: STEPS, stepIndex: 3, status: 'live' }, LS),
	[CH]: question(CH, L, 'challenge'),
	[GQ]: question(GQ, L, 'guiding'),
	[P1]: option(P1, CH, S2, 'Noa', TABLE2),
	[PM]: option(PM, CH, S1, 'Dana', TABLE1, { hide: true }),
	[A2]: option(A2, GQ, S2, 'Noa', TABLE2),
	[LP]: lesson(LP, { steps: STEPS, stepIndex: 3, status: 'paused' }),
	[CPN]: question(CPN, LP, 'challenge'),
	[GP]: question(GP, LP, 'guiding'),
	[PP]: { ...option(PP, CPN, S2, 'Noa', `${LP}--2`), parents: [HOME, LP, CPN] },
};

export const SUBSCRIPTIONS = [
	sub(T, HOME, 'admin'),
	sub(T, L, 'admin'),
	sub(T, LS, 'admin'),
	sub(T, LP, 'admin'),
	sub(S1, L, 'member', { tableId: TABLE1, user: { uid: S1, displayName: 'Dana' } }),
	sub(S2, L, 'member', { tableId: TABLE2, user: { uid: S2, displayName: 'Noa' } }),
	sub(BANNED, L, 'banned', { tableId: TABLE1 }),
	sub(S1, LS, 'member', { tableId: `${LS}--1` }),
	sub(S1, LP, 'member', { tableId: `${LP}--1`, user: { uid: S1, displayName: 'Dana' } }),
];

export async function makeClassWorld(suite, extraSeed) {
	const env = await makeEnv(suite);
	await seed(env, async (db) => {
		for (const [id, data] of Object.entries(STATEMENTS)) await setDoc(doc(db, 'statements', id), data);
		for (const s of SUBSCRIPTIONS) await setDoc(doc(db, 'statementsSubscribe', s.statementsSubscribeId), s);
		await setDoc(doc(db, 'classTables', TABLE1), { mainId: L, tableId: TABLE1, memberUids: [S1, BANNED] });
		await setDoc(doc(db, 'classTables', TABLE2), { mainId: L, tableId: TABLE2, memberUids: [S2] });
		if (extraSeed) await extraSeed(db);
	});

	return env;
}

/** A Class student signs in anonymously. `null` is a signed-out visitor. */
export function dbOf(env, uid) {
	return uid
		? env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore()
		: env.unauthenticatedContext().firestore();
}

/** A new option written by a client, the shape join-class's createTableAnswer sends. */
export const newOption = (id, parentId, uid, extra = {}) => ({
	statementId: id,
	statement: 'hi',
	parentId,
	topParentId: HOME,
	parents: [HOME, L, parentId],
	statementType: 'option',
	creatorId: uid,
	creator: { uid, displayName: uid },
	createdAt: 2,
	lastUpdate: 2,
	consensus: 0,
	accessScope: 'open',
	...extra,
});
