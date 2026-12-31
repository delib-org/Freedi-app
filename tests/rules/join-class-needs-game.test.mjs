import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { makeEnv, seed } from './helpers.mjs';

/**
 * join-class needs game (docs/architecture/join-class-needs-game-architecture.md 2).
 * Who needs what is private: a student reads only their own need, picks and comparisons;
 * the teacher reads the needs and the proposals, never who picked or placed what.
 */
describe('join-class needs game rules', () => {
	let env;

	const MAIN = 'main-needs';
	const TEACHER = 'uTeacher';
	const S1 = 'uStudent1'; // holds the pen of table 1
	const S2 = 'uStudent2'; // same table
	const S3 = 'uStudent3'; // another table
	const BANNED = 'uBanned';
	const OUTSIDER = 'uOutsider';
	const T0 = 1_800_000_000_000;
	const TABLE = `${MAIN}--1`;

	const as = (uid) => env.authenticatedContext(uid).firestore();
	const ownId = (uid) => `${MAIN}--${uid}`;
	const denied = async (promise) => {
		const error = await assertFails(promise);
		// Refused by the rule itself, never by its expression budget.
		assert.equal(String(error?.message ?? '').includes('maximum of 1000 expressions'), false);
	};

	const choice = (uid, extra = {}) => ({
		mainId: MAIN,
		uid,
		ranked: ['n1', 'n2'],
		needsVersion: 1,
		updatedAt: T0,
		...extra,
	});
	const setGame = (change) =>
		seed(env, (db) => updateDoc(doc(db, 'classNeedsGames', MAIN), change));
	const setStatus = (status) =>
		seed(env, (db) =>
			updateDoc(doc(db, 'statements', MAIN), { 'statementSettings.lessonPlan.status': status }),
		);

	before(async () => {
		env = await makeEnv('join-class-needs-game');
	});
	after(async () => {
		await env.cleanup();
	});

	beforeEach(async () => {
		await env.clearFirestore();
		await seed(env, async (db) => {
			await setDoc(doc(db, 'statements', MAIN), {
				statementId: MAIN,
				creatorId: TEACHER,
				statementSettings: { lessonPlan: { steps: ['waiting'], stepIndex: 0, status: 'live' } },
			});
			for (const [uid, role] of [[TEACHER, 'admin'], [S1, 'member'], [S2, 'member'], [S3, 'member'], [BANNED, 'banned']]) {
				await setDoc(doc(db, 'statementsSubscribe', `${uid}--${MAIN}`), { statementId: MAIN, userId: uid, role });
			}
			await setDoc(doc(db, 'classTables', TABLE), { tableId: TABLE, mainId: MAIN, memberUids: [S1, S2], writerUid: S1 });
			await setDoc(doc(db, 'classNeedsGames', MAIN), {
				mainId: MAIN,
				needsState: 'open',
				stepIndex: 1,
				plan: { steps: [{ type: 'needsPick' }, { type: 'compare' }, { type: 'results' }, { type: 'groupProposal' }] },
			});
			await setDoc(doc(db, 'classNeedsGames', MAIN, 'server', 'finals'), { finals: [] });
			await setDoc(doc(db, 'classOwnQuestions', 'own1'), { mainId: MAIN, uid: S1, tableId: TABLE, text: 'x', sentAt: T0 });
			for (const uid of [S1, S2, S3]) {
				await setDoc(doc(db, 'classRawNeeds', ownId(uid)), { mainId: MAIN, uid, tableId: TABLE, text: 'x', sentAt: T0 });
				await setDoc(doc(db, 'classComparisons', ownId(uid)), {
					mainId: MAIN,
					uid,
					rows: ['n1', 'n2'],
					dealt: [{ key: 'k1' }, { key: 'k2' }],
					needsVersion: 1,
					dealtAt: T0,
				});
			}
			await setDoc(doc(db, 'classNeedChoices', ownId(S2)), choice(S2, { late: true }));
			await setDoc(doc(db, 'classGroupProposals', TABLE), { mainId: MAIN, tableId: TABLE });
			await setDoc(doc(db, 'classProposalChecks', `${MAIN}--h`), { mainId: MAIN, coverage: {} });
		});
	});

	it('the game: anyone signed in gets it, nobody lists or writes it', async () => {
		await assertSucceeds(getDoc(doc(as(S1), 'classNeedsGames', MAIN)));
		await denied(getDoc(doc(env.unauthenticatedContext().firestore(), 'classNeedsGames', MAIN)));
		await denied(getDocs(collection(as(TEACHER), 'classNeedsGames')));
		for (const uid of [S1, TEACHER]) {
			await denied(updateDoc(doc(as(uid), 'classNeedsGames', MAIN), { stepIndex: 2 }));
			await denied(setDoc(doc(as(uid), 'classNeedsGames', 'planted'), { mainId: 'planted' }));
		}
	});

	it('the final proposals and the cached checks: no client at all', async () => {
		for (const uid of [S1, TEACHER]) {
			await denied(getDoc(doc(as(uid), 'classNeedsGames', MAIN, 'server', 'finals')));
			await denied(getDoc(doc(as(uid), 'classProposalChecks', `${MAIN}--h`)));
			await denied(setDoc(doc(as(uid), 'classProposalChecks', `${MAIN}--new`), { mainId: MAIN }));
		}
	});

	const rawNeedsOf = (uid) =>
		getDocs(query(collection(as(uid), 'classRawNeeds'), where('mainId', '==', MAIN)));

	it('a raw need: its owner and the teacher read it, no client writes it', async () => {
		await assertSucceeds(getDoc(doc(as(S1), 'classRawNeeds', ownId(S1))));
		await denied(getDoc(doc(as(S2), 'classRawNeeds', ownId(S1))));
		await assertSucceeds(rawNeedsOf(TEACHER));
		for (const uid of [S1, BANNED, OUTSIDER]) await denied(rawNeedsOf(uid));
		await denied(updateDoc(doc(as(S1), 'classRawNeeds', ownId(S1)), { text: 'y' }));
		await denied(setDoc(doc(as(BANNED), 'classRawNeeds', ownId(BANNED)), { mainId: MAIN, uid: BANNED, text: 'y' }));
	});

	it("a group's own question: only the teacher learns who wrote it, not even its writer reads it here", async () => {
		const ref = (uid) => doc(as(uid), 'classOwnQuestions', 'own1');
		const listed = (uid) =>
			getDocs(query(collection(as(uid), 'classOwnQuestions'), where('mainId', '==', MAIN)));
		await assertSucceeds(getDoc(ref(TEACHER)));
		await assertSucceeds(listed(TEACHER));
		for (const uid of [S1, S2, BANNED, OUTSIDER]) {
			await denied(getDoc(ref(uid)));
			await denied(listed(uid));
		}
		await denied(getDocs(collection(as(TEACHER), 'classOwnQuestions')));
		for (const uid of [S1, TEACHER]) await denied(updateDoc(ref(uid), { text: 'y' }));
		await denied(setDoc(doc(as(S1), 'classOwnQuestions', 'own2'), { mainId: MAIN, uid: S1, text: 'y' }));
		// The table a group reads is the server's too.
		await denied(updateDoc(doc(as(S1), 'classTables', TABLE), { guiding: { visit: 1, rounds: {} } }));
	});

	it("a missing own doc answers 'missing'; another's is refused", async () => {
		for (const name of ['classRawNeeds', 'classNeedChoices', 'classComparisons']) {
			const snap = await assertSucceeds(getDoc(doc(as(OUTSIDER), name, ownId(OUTSIDER))));
			assert.equal(snap.exists(), false);
			await denied(getDoc(doc(as(S1), name, ownId('nobody'))));
		}
	});

	it('picks: the owner writes and reads them, nobody else sees them', async () => {
		const ref = (uid, owner = uid) => doc(as(uid), 'classNeedChoices', ownId(owner));
		await assertSucceeds(setDoc(ref(S1), choice(S1)));
		await assertSucceeds(setDoc(ref(S1), choice(S1, { ranked: ['n3', 'n1', 'n2'], confirmedAt: T0 })));
		await assertSucceeds(getDoc(ref(S1)));
		for (const uid of [S2, TEACHER]) await denied(getDoc(ref(uid, S1)));
		await denied(getDocs(query(collection(as(TEACHER), 'classNeedChoices'), where('mainId', '==', MAIN))));
		await denied(setDoc(ref(S3, S1), choice(S1)));
		await denied(deleteDoc(ref(S1)));
	});

	it('picks: a wrong shape is refused, and `late` stays the server’s', async () => {
		const mine = doc(as(S1), 'classNeedChoices', ownId(S1));
		await denied(setDoc(mine, choice(S1, { ranked: ['n1', 'n2', 'n3', 'n4'] })));
		await denied(setDoc(mine, choice(S1, { ranked: [1] })));
		await denied(setDoc(mine, choice(S1, { ranked: ['x'.repeat(101)] })));
		await denied(setDoc(mine, choice(S1, { points: 9 })));
		await denied(setDoc(mine, choice(S1, { late: false })));
		await denied(setDoc(doc(as(S1), 'classNeedChoices', 'elsewhere'), choice(S1)));
		const late = doc(as(S2), 'classNeedChoices', ownId(S2));
		await assertSucceeds(updateDoc(late, { ranked: ['n2'] }));
		await denied(updateDoc(late, { late: false }));
		await denied(updateDoc(late, { mainId: 'other' }));
		await denied(updateDoc(late, { uid: S1 }));
	});

	it('picks: only members, only while the needs are open and the lesson runs', async () => {
		const pick = (uid) => setDoc(doc(as(uid), 'classNeedChoices', ownId(uid)), choice(uid));
		await denied(pick(OUTSIDER));
		await denied(pick(BANNED));
		await seed(env, (db) => setDoc(doc(db, 'classNeedChoices', ownId(BANNED)), choice(BANNED)));
		await denied(pick(BANNED));
		await setGame({ needsState: 'proposed' });
		await denied(pick(S1));
		await setGame({ needsState: 'open' });
		await setStatus('paused');
		await denied(pick(S1));
		await setStatus('live');
		await assertSucceeds(pick(S1));
	});

	const draft = (uid, text = 'Our proposal', extra = {}) => ({
		draft: { form: 'text', text },
		draftAt: T0,
		draftBy: uid,
		...extra,
	});
	const proposal = (uid) => doc(as(uid), 'classGroupProposals', TABLE);

	it('a proposal: its table and the teacher read it', async () => {
		for (const uid of [S1, S2, TEACHER]) await assertSucceeds(getDoc(proposal(uid)));
		for (const uid of [S3, OUTSIDER]) await denied(getDoc(proposal(uid)));
		const all = (uid) => getDocs(query(collection(as(uid), 'classGroupProposals'), where('mainId', '==', MAIN)));
		await assertSucceeds(all(TEACHER));
		await denied(all(S1));
	});

	it('a draft: only the pen holder, only the draft, only while groups write', async () => {
		await denied(updateDoc(proposal(S1), draft(S1)));
		await setGame({ stepIndex: 3 });
		await assertSucceeds(updateDoc(proposal(S1), draft(S1)));
		for (const uid of [S2, S3, TEACHER]) await denied(updateDoc(proposal(uid), draft(uid)));
		await denied(updateDoc(proposal(S1), draft(S2)));
		await denied(updateDoc(proposal(S1), draft(S1, 'x'.repeat(601))));
		await denied(updateDoc(proposal(S1), draft(S1, 'ok', { sent: { version: 1 } })));
		await denied(updateDoc(proposal(S1), { check: { coverage: { n1: 1 } } }));
		await denied(setDoc(doc(as(S1), 'classGroupProposals', `${MAIN}--9`), { mainId: MAIN }));
		await denied(deleteDoc(proposal(S1)));
		await setStatus('paused');
		await denied(updateDoc(proposal(S1), draft(S1)));
	});

	it('a draft in a game that rates: also while the groups improve, and in no other part of the rating', async () => {
		const parts = [{ key: 'dealing' }, { key: 'rate' }, { key: 'improve' }, { key: 'rateAgain' }];
		await setGame({ plan: { steps: [{ type: 'needsPick' }, { type: 'rate', parts }] }, stepIndex: 1, partIndex: 1 });
		await denied(updateDoc(proposal(S1), draft(S1)));
		await setGame({ partIndex: 2 });
		await assertSucceeds(updateDoc(proposal(S1), draft(S1)));
		await denied(updateDoc(proposal(S2), draft(S2)));
		await denied(updateDoc(proposal(S1), draft(S1, 'ok', { marks: { counts: { n1: 9 } } })));
		await denied(updateDoc(proposal(S1), draft(S1, 'ok', { entry: { state: 'ok' } })));
		await setGame({ partIndex: 3 });
		await denied(updateDoc(proposal(S1), draft(S1)));
	});

	it("what the class marked as missing is on the group's own proposal: its table and the teacher, no other group", async () => {
		await seed(env, (db) => updateDoc(doc(db, 'classGroupProposals', TABLE), { marks: { hash: 'h', counts: { n1: 4 }, builtAt: T0 } }));
		for (const uid of [S1, S2, TEACHER]) await assertSucceeds(getDoc(proposal(uid)));
		for (const uid of [S3, OUTSIDER]) await denied(getDoc(proposal(uid)));
	});

	it('ratings: only the owner reads them, and no client writes a face, a card or a mark', async () => {
		const ratings = (uid, owner) => doc(as(uid), 'classProposalRatings', ownId(owner));
		await seed(env, async (db) => {
			for (const uid of [S1, S2]) {
				await setDoc(doc(db, 'classProposalRatings', ownId(uid)), {
					mainId: MAIN,
					uid,
					cards: [{ key: 'k1', body: { form: 'text', text: 'x' }, round: 1, set: 1, at: T0 }],
					ratings: {},
					missing: {},
					left: 0,
					updatedAt: T0,
				});
			}
		});
		await assertSucceeds(getDoc(ratings(S1, S1)));
		for (const uid of [S2, TEACHER, OUTSIDER, BANNED]) await denied(getDoc(ratings(uid, S1)));
		// A student with nothing yet: their own missing doc answers "missing"; another's is refused.
		await assertSucceeds(getDoc(ratings(S3, S3)));
		await denied(getDoc(ratings(S3, OUTSIDER)));
		await denied(updateDoc(ratings(S1, S1), { 'ratings.k1': 1 }));
		await denied(updateDoc(ratings(S1, S1), { 'missing.k1': 'n1' }));
		await denied(updateDoc(ratings(S1, S1), { cards: [] }));
		await denied(setDoc(ratings(S3, S3), { mainId: MAIN, uid: S3, cards: [], ratings: {} }));
		await denied(deleteDoc(ratings(S1, S1)));
		for (const uid of [S1, TEACHER]) {
			await denied(getDocs(query(collection(as(uid), 'classProposalRatings'), where('mainId', '==', MAIN))));
		}
	});

	it('the rating pool and the counts: no client at all', async () => {
		await seed(env, async (db) => {
			await setDoc(doc(db, 'classNeedsGames', MAIN, 'server', 'ratingPool'), { proposals: [] });
			await setDoc(doc(db, 'classNeedsGames', MAIN, 'server', 'ratingCounts'), { load: {}, rated: {} });
		});
		for (const uid of [S1, TEACHER]) {
			for (const id of ['ratingPool', 'ratingCounts']) {
				await denied(getDoc(doc(as(uid), 'classNeedsGames', MAIN, 'server', id)));
				await denied(setDoc(doc(as(uid), 'classNeedsGames', MAIN, 'server', id), { rated: { k1: 99 } }));
			}
		}
	});

	it('earlier versions of a draft: the pen holder keeps them, bounded like the draft', async () => {
		await setGame({ stepIndex: 3 });
		const full = Array.from({ length: 15 }, () => 'x'.repeat(600));
		for (const history of [[], ['', 'Half a plan'], full]) {
			await assertSucceeds(updateDoc(proposal(S1), draft(S1, 'ok', { history })));
		}
		for (const history of [[...full, 'x'], ['x'.repeat(601)], [...full.slice(1), 'x'.repeat(601)], [5], [{ a: 1 }], 'x']) {
			await denied(updateDoc(proposal(S1), draft(S1, 'ok', { history })));
		}
		for (const uid of [S2, S3, TEACHER]) {
			await denied(updateDoc(proposal(uid), draft(uid, 'ok', { history: ['x'] })));
		}
		await denied(updateDoc(proposal(S2), { history: [] }));
		await assertSucceeds(getDoc(proposal(S2)));
		await denied(getDoc(proposal(S3)));
	});

	it('a comparison: the owner places while the class compares, and nothing else', async () => {
		const mine = doc(as(S1), 'classComparisons', ownId(S1));
		await assertSucceeds(updateDoc(mine, { placements: { n1: 'k1' }, doneAt: T0 }));
		await denied(updateDoc(mine, { placements: { other: 'k1' } }));
		await denied(updateDoc(mine, { placements: { n1: 'k9' } }));
		await denied(updateDoc(mine, { placements: { n1: { long: 'x'.repeat(5000) } } }));
		await denied(updateDoc(mine, { rows: ['n9'] }));
		await denied(updateDoc(doc(as(S2), 'classComparisons', ownId(S1)), { doneAt: T0 }));
		for (const uid of [S2, TEACHER]) await denied(getDoc(doc(as(uid), 'classComparisons', ownId(S1))));
		await denied(setDoc(doc(as(OUTSIDER), 'classComparisons', ownId(OUTSIDER)), { mainId: MAIN, uid: OUTSIDER }));
		await setGame({ stepIndex: 2 });
		await denied(updateDoc(mine, { placements: { n1: 'k2' } }));
	});

	it('a comparison with one or three proposals takes a placement of each of them only', async () => {
		const mine = doc(as(S1), 'classComparisons', ownId(S1));
		for (const keys of [['k1'], ['k1', 'k2', 'k3']]) {
			await env.withSecurityRulesDisabled((ctx) =>
				updateDoc(doc(ctx.firestore(), 'classComparisons', ownId(S1)), { dealt: keys.map((key) => ({ key })) }),
			);
			for (const key of keys) await assertSucceeds(updateDoc(mine, { placements: { n1: key } }));
			await denied(updateDoc(mine, { placements: { n1: 'k9' } }));
		}
	});

	it('"my phone is ready": only the student, on their own subscription, and only a time', async () => {
		const mine = (uid) => doc(as(uid), 'statementsSubscribe', `${S1}--${MAIN}`);
		await denied(updateDoc(mine(S1), { needsReadyAt: 'now' }));
		await denied(updateDoc(mine(S2), { needsReadyAt: T0 }));
		await assertSucceeds(updateDoc(mine(S1), { needsReadyAt: T0 }));
	});

	// Groups the students open: the four digits that let a phone in (classTables.groupCode).
	it('shows a group code to its members and the teacher only, and to no query for it', async () => {
		await seed(env, (db) => updateDoc(doc(db, 'classTables', TABLE), { groupCode: '4821' }));
		for (const uid of [S1, S2, TEACHER]) {
			const snap = await assertSucceeds(getDoc(doc(as(uid), 'classTables', TABLE)));
			assert.equal(snap.data().groupCode, '4821');
		}
		for (const uid of [S3, BANNED, OUTSIDER]) {
			await denied(getDoc(doc(as(uid), 'classTables', TABLE)));
			const tables = collection(as(uid), 'classTables');
			await denied(getDocs(query(tables, where('groupCode', '==', '4821'))));
			await denied(getDocs(query(tables, where('mainId', '==', MAIN))));
		}
		await denied(updateDoc(doc(as(S3), 'classTables', TABLE), { memberUids: [S1, S2, S3] }));
		await denied(updateDoc(doc(as(S1), 'classTables', TABLE), { groupCode: '0000' }));
	});

	const readingGame = (partIndex) =>
		setGame({
			plan: {
				steps: [
					{ type: 'needsPick' },
					{ type: 'rate', parts: [{ key: 'gather' }, { key: 'teacherRead' }, { key: 'dealing' }] },
				],
			},
			stepIndex: 1,
			partIndex,
		});

	it("the teacher's check: a returned group drafts while she reads, and no other group reads the text", async () => {
		await readingGame(0);
		await denied(updateDoc(proposal(S1), draft(S1)));
		await readingGame(1);
		await assertSucceeds(updateDoc(proposal(S1), draft(S1)));
		await denied(updateDoc(proposal(S1), { approved: { hash: 'h', at: T0, by: 'teacher' } }));
		await denied(updateDoc(proposal(S1), draft(S1, 'ok', { sent: { hash: 'h' } })));
		for (const uid of [S3, OUTSIDER, BANNED]) await denied(getDoc(proposal(uid)));
		await readingGame(2);
		await denied(updateDoc(proposal(S1), draft(S1)));
	});

	const markOf = (uid, owner = uid) => doc(as(uid), 'classAwayMarks', ownId(owner));
	const mark = (uid, extra = {}) => ({ mainId: MAIN, uid, updatedAt: T0, ...extra });
	const marksOf = (uid) =>
		getDocs(query(collection(as(uid), 'classAwayMarks'), where('mainId', '==', MAIN)));

	it('away marks: a member writes only their own, and only the teacher reads them', async () => {
		await assertSucceeds(setDoc(markOf(S1), mark(S1, { awayAt: T0 })));
		await assertSucceeds(setDoc(markOf(S1), mark(S1)));
		await assertSucceeds(setDoc(markOf(S3), mark(S3)));
		await assertSucceeds(getDoc(markOf(TEACHER, S1)));
		// One who never left has no doc: her get answers "missing".
		await assertSucceeds(getDoc(markOf(TEACHER, S2)));
		await assertSucceeds(marksOf(TEACHER));
		for (const uid of [S1, S2, S3, BANNED, OUTSIDER]) {
			await denied(getDoc(markOf(uid, S1)));
			await denied(marksOf(uid));
		}
		await denied(getDocs(collection(as(TEACHER), 'classAwayMarks')));
		await denied(deleteDoc(markOf(S1)));
		await denied(deleteDoc(markOf(TEACHER, S1)));
	});

	it("away marks: not another's, not another shape, not outside a running lesson's game", async () => {
		await denied(setDoc(markOf(S2, S1), mark(S1)));
		await denied(setDoc(markOf(S2, S1), mark(S2)));
		await denied(setDoc(markOf(TEACHER, S1), mark(S1)));
		await denied(setDoc(markOf(S1), mark(S1, { note: 'x' })));
		await denied(setDoc(markOf(S1), mark(S1, { awayAt: 'now' })));
		await denied(setDoc(markOf(S1), mark(S1, { updatedAt: 'now' })));
		await denied(setDoc(markOf(S1), { mainId: MAIN, uid: S1 }));
		await denied(setDoc(markOf(S1), mark(S1, { mainId: 'other' })));
		await denied(setDoc(markOf(OUTSIDER), mark(OUTSIDER)));
		await denied(setDoc(markOf(BANNED), mark(BANNED)));
		await denied(
			setDoc(doc(as(S1), 'classAwayMarks', `nogame--${S1}`), mark(S1, { mainId: 'nogame' })),
		);
		await setStatus('ended');
		await denied(setDoc(markOf(S1), mark(S1)));
	});
});
