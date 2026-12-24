import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, FieldPath, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { makeEnv, seed } from './helpers.mjs';

/** `readMarks/{uid}--{topParentId}`: what one person has read in one space. Theirs alone. */
describe('/readMarks', () => {
	let env;
	const ME = 'me';
	const marks = (over = {}) => ({
		userId: ME,
		topParentId: 'space',
		seen: { answer: { count: 2, at: 1 } },
		lastUpdate: 1,
		...over,
	});
	const mine = (uid = ME) => doc(env.authenticatedContext(uid).firestore(), 'readMarks', `${ME}--space`);
	const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`s${i}`, { count: 1, at: i }]));

	before(async () => {
		env = await makeEnv('read-marks');
	});
	after(async () => {
		await env?.cleanup();
	});
	beforeEach(async () => {
		await env.clearFirestore();
	});
	const seedMine = () => seed(env, (db) => setDoc(doc(db, 'readMarks', `${ME}--space`), marks()));

	it('lets a person read a document that is not there yet', async () => {
		await assertSucceeds(getDoc(mine()));
	});
	it('lets a person create, change and delete their own', async () => {
		await assertSucceeds(setDoc(mine(), marks()));
		await assertSucceeds(updateDoc(mine(), 'lastUpdate', 2, new FieldPath('seen', 'b'), { count: 1, at: 2 }));
		await assertSucceeds(deleteDoc(mine()));
	});
	it('refuses everyone else', async () => {
		await seedMine();
		await assertFails(getDoc(mine('other')));
		await assertFails(setDoc(mine('other'), marks()));
		await assertFails(updateDoc(mine('other'), { lastUpdate: 2 }));
		await assertFails(deleteDoc(mine('other')));
		const visitor = env.unauthenticatedContext().firestore();
		await assertFails(getDoc(doc(visitor, 'readMarks', `${ME}--space`)));
	});
	it('refuses a list, even of one’s own', async () => {
		const db = env.authenticatedContext(ME).firestore();
		await assertFails(getDocs(query(collection(db, 'readMarks'), where('userId', '==', ME))));
	});
	it('refuses a document that names another person or space, or extra fields', async () => {
		await assertFails(setDoc(mine(), marks({ userId: 'other' })));
		await assertFails(setDoc(mine(), marks({ topParentId: 'elsewhere' })));
		await assertFails(setDoc(mine(), marks({ role: 'admin' })));
		await assertFails(setDoc(mine(), marks({ seen: 'all' })));
	});
	it('holds 2000 marks and no more', async () => {
		await assertSucceeds(setDoc(mine(), marks({ seen: many(2000) })));
		await assertFails(setDoc(mine(), marks({ seen: many(2001) })));
	});
});
