import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import { makeEnv, seed, statementDoc } from './helpers.mjs';

/**
 * Hosts hold a record on spaces and questions only. Nobody but its author has a
 * record on an answer or a message, so these tests seed none for the hosts: a
 * leftover copy would hide a mistake.
 *
 *   space -> q -> answer -> message
 *              -> sub (a question) -> subAnswer -> subMessage
 */
const TOP_HOST = 'top-host';
const Q_HOST = 'q-host';
const AUTHOR = 'author';
const WRITER = 'writer';
const MEMBER = 'member';

const TREE = [
	['space', 'owner', { statementType: 'group', parentId: 'top', topParentId: 'space', parents: [] }],
	['q', 'owner', { statementType: 'question', parentId: 'space', parents: ['space'] }],
	['answer', AUTHOR, { parentId: 'q', parents: ['space', 'q'] }],
	['message', WRITER, { statementType: 'statement', parentId: 'answer', parents: ['space', 'answer'] }],
	['sub', 'owner', { statementType: 'question', parentId: 'q', parents: ['space', 'q'] }],
	['subAnswer', AUTHOR, { parentId: 'sub', parents: ['space', 'sub'] }],
	['subMessage', WRITER, { statementType: 'statement', parentId: 'subAnswer', parents: ['space', 'subAnswer'] }],
];
const ROLES = [
	[TOP_HOST, 'space', 'admin'],
	[Q_HOST, 'q', 'admin'],
	[AUTHOR, 'answer', 'admin'],
	[AUTHOR, 'subAnswer', 'admin'],
	[WRITER, 'message', 'admin'],
	[MEMBER, 'q', 'member'],
	['banned', 'q', 'banned'],
];

describe('/statements — hosts with no record on answers and messages', () => {
	let env;

	before(async () => {
		env = await makeEnv('statements-hosts-without-copies');
	});
	after(async () => {
		await env?.cleanup();
	});
	beforeEach(async () => {
		await env.clearFirestore();
		await seed(env, async (store) => {
			for (const [id, uid, fields] of TREE) {
				const overrides = { topParentId: 'space', accessScope: 'open', ...fields };
				await setDoc(doc(store, 'statements', id), statementDoc({ statementId: id, uid, overrides }));
			}
			for (const [uid, statementId, role] of ROLES) {
				await setDoc(doc(store, 'statementsSubscribe', `${uid}--${statementId}`), { userId: uid, statementId, role, user: { uid } });
			}
		});
	});

	const target = (uid, id) => doc(env.authenticatedContext(uid).firestore(), 'statements', id);

	for (const [uid, id] of [
		[TOP_HOST, 'answer'],
		[TOP_HOST, 'message'],
		[TOP_HOST, 'subMessage'],
		[Q_HOST, 'answer'],
		[Q_HOST, 'message'],
		[AUTHOR, 'message'],
	]) {
		it(`${uid} edits, hides, restores and deletes the ${id}`, async () => {
			await assertSucceeds(updateDoc(target(uid, id), { statement: 'edited by a host' }));
			await assertSucceeds(updateDoc(target(uid, id), { hide: true }));
			await assertSucceeds(updateDoc(target(uid, id), { hide: false }));
			await assertSucceeds(deleteDoc(target(uid, id)));
		});
	}

	for (const [uid, id] of [
		[MEMBER, 'answer'],
		[MEMBER, 'message'],
		['banned', 'message'],
		['outsider', 'answer'],
		['outsider', 'message'],
		[WRITER, 'answer'],
		// The nearest question decides: a host of the question above it does not.
		[Q_HOST, 'subAnswer'],
		[Q_HOST, 'subMessage'],
	]) {
		it(`${uid} may not edit, hide or delete the ${id}`, async () => {
			await assertFails(updateDoc(target(uid, id), { statement: 'not mine' }));
			await assertFails(updateDoc(target(uid, id), { hide: true }));
			await assertFails(deleteDoc(target(uid, id)));
		});
	}

	it('a host of the question restores a message the language check hid, its writer does not', async () => {
		const mark = { reason: 'inappropriate-language', hiddenAt: 1, eventId: 'e1' };
		await seed(env, (store) => updateDoc(doc(store, 'statements', 'message'), { hide: true, answerModeration: mark }));
		await assertFails(updateDoc(target(WRITER, 'message'), { hide: false }));
		await assertSucceeds(updateDoc(target(Q_HOST, 'message'), { hide: false }));
	});
});
