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
 * `classSeatClaims/{requesterUid}--{mainId}`: "it's me" requests (audit S1).
 * The server writes them; the requester reads their own, the lesson's admins
 * read and list them; no client writes one, the teacher included.
 */
describe('classSeatClaims', () => {
	let env;

	const TEACHER = 'user-teacher';
	const REQUESTER = 'user-requester';
	const SEATED = 'user-seated';
	const OTHER_TEACHER = 'user-other-teacher';
	const MAIN = 'main-1';
	const OTHER_MAIN = 'main-2';
	const CLAIM = `${REQUESTER}--${MAIN}`;
	const T0 = 1_800_000_000_000;

	const claim = (overrides = {}) => ({
		claimId: CLAIM,
		mainId: MAIN,
		requesterUid: REQUESTER,
		fullName: 'Dana Levi',
		seatId: 'seat-1',
		status: 'pending',
		createdAt: T0,
		lastUpdate: T0,
		...overrides,
	});

	before(async () => {
		env = await makeEnv('seat-claims');
		await seed(env, async (db) => {
			await setDoc(doc(db, 'statementsSubscribe', `${TEACHER}--${MAIN}`), {
				statementId: MAIN,
				userId: TEACHER,
				role: 'admin',
			});
			await setDoc(doc(db, 'statementsSubscribe', `${OTHER_TEACHER}--${OTHER_MAIN}`), {
				statementId: OTHER_MAIN,
				userId: OTHER_TEACHER,
				role: 'admin',
			});
			await setDoc(doc(db, 'statementsSubscribe', `${SEATED}--${MAIN}`), {
				statementId: MAIN,
				userId: SEATED,
				role: 'member',
			});
			await setDoc(doc(db, 'classSeatClaims', CLAIM), claim());
		});
	});

	after(async () => {
		await env?.cleanup();
	});

	const dbOf = (uid) => env.authenticatedContext(uid).firestore();

	it('lets the requester read their own request, and their own missing one', async () => {
		await assertSucceeds(getDoc(doc(dbOf(REQUESTER), 'classSeatClaims', CLAIM)));
		await assertSucceeds(getDoc(doc(dbOf(REQUESTER), 'classSeatClaims', `${REQUESTER}--${OTHER_MAIN}`)));
	});

	it("refuses another student, the seated one included, and someone else's missing id", async () => {
		await assertFails(getDoc(doc(dbOf(SEATED), 'classSeatClaims', CLAIM)));
		await assertFails(getDoc(doc(dbOf(SEATED), 'classSeatClaims', `${REQUESTER}--${OTHER_MAIN}`)));
		await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'classSeatClaims', CLAIM)));
	});

	it("lets the lesson's admin read and list the lesson's requests", async () => {
		await assertSucceeds(getDoc(doc(dbOf(TEACHER), 'classSeatClaims', CLAIM)));
		await assertSucceeds(
			getDocs(query(collection(dbOf(TEACHER), 'classSeatClaims'), where('mainId', '==', MAIN))),
		);
	});

	it("refuses another lesson's teacher, and every unfiltered list", async () => {
		await assertFails(getDoc(doc(dbOf(OTHER_TEACHER), 'classSeatClaims', CLAIM)));
		await assertFails(
			getDocs(query(collection(dbOf(OTHER_TEACHER), 'classSeatClaims'), where('mainId', '==', MAIN))),
		);
		await assertFails(getDocs(collection(dbOf(TEACHER), 'classSeatClaims')));
		await assertFails(
			getDocs(query(collection(dbOf(REQUESTER), 'classSeatClaims'), where('mainId', '==', MAIN))),
		);
	});

	it('refuses every client write, by the requester or the teacher', async () => {
		await assertFails(setDoc(doc(dbOf(REQUESTER), 'classSeatClaims', `${REQUESTER}--${OTHER_MAIN}`), claim({ mainId: OTHER_MAIN })));
		await assertFails(updateDoc(doc(dbOf(REQUESTER), 'classSeatClaims', CLAIM), { status: 'approved' }));
		await assertFails(updateDoc(doc(dbOf(TEACHER), 'classSeatClaims', CLAIM), { status: 'approved' }));
		await assertFails(deleteDoc(doc(dbOf(TEACHER), 'classSeatClaims', CLAIM)));
	});
});
