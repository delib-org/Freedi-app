import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { makeEnv, seed, statementDoc } from './helpers.mjs';

/**
 * Replying to an answer makes a person follow it, so an answer's records are its
 * author (email included) and its followers. They do not see each other: only the
 * hosts above read them all.
 *
 *   space -> q -> answer -> message
 */
describe('/statementsSubscribe — records on an answer', () => {
	let env;
	const db = (uid) => env.authenticatedContext(uid).firestore();
	const record = (reader, id) => getDoc(doc(db(reader), 'statementsSubscribe', id));
	const listOf = (reader, statementId) =>
		getDocs(query(collection(db(reader), 'statementsSubscribe'), where('statementId', '==', statementId)));

	before(async () => {
		env = await makeEnv('subscription-item-followers');
		await seed(env, async (store) => {
			const put = (id, uid, overrides) =>
				setDoc(doc(store, 'statements', id), statementDoc({ statementId: id, uid, overrides: { topParentId: 'space', ...overrides } }));
			await put('space', 'owner', { statementType: 'group', parentId: 'top', parents: [] });
			await put('q', 'owner', { statementType: 'question', parentId: 'space', parents: ['space'] });
			await put('answer', 'author', { statementType: 'option', parentId: 'q', parents: ['space', 'q'] });
			await put('message', 'replier', { statementType: 'statement', parentId: 'answer', parents: ['space', 'answer'] });
			for (const [uid, id, role] of [
				['top-host', 'space', 'admin'],
				['q-host', 'q', 'admin'],
				['member', 'q', 'member'],
				['member2', 'q', 'member'],
				['author', 'answer', 'admin'],
				['replier', 'answer', 'member'],
				['replier2', 'answer', 'member'],
				['replier', 'message', 'admin'],
				['replier2', 'message', 'member'],
			]) {
				await setDoc(doc(store, 'statementsSubscribe', `${uid}--${id}`), { userId: uid, statementId: id, role, user: { uid, email: 'private' } });
			}
		});
	});
	after(async () => {
		await env?.cleanup();
	});

	it('a follower and the author read their own record only', async () => {
		await assertSucceeds(record('replier', 'replier--answer'));
		await assertSucceeds(record('author', 'author--answer'));
		await assertFails(record('replier', 'author--answer'));
		await assertFails(record('replier', 'replier2--answer'));
		await assertFails(record('author', 'replier--answer'));
		await assertFails(listOf('replier', 'answer'));
		await assertFails(listOf('author', 'answer'));
	});
	it('a member of the question reads none of them', async () => {
		await assertFails(record('member', 'author--answer'));
		await assertFails(listOf('member', 'answer'));
	});
	it('the hosts of the question and of the space read them all', async () => {
		for (const host of ['q-host', 'top-host']) {
			await assertSucceeds(record(host, 'author--answer'));
			await assertSucceeds(listOf(host, 'answer'));
			await assertSucceeds(listOf(host, 'message'));
		}
	});
	it('members of a question still see each other', async () => {
		await assertSucceeds(record('member', 'member2--q'));
		await assertSucceeds(listOf('member', 'q'));
	});
});
