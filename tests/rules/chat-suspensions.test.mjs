import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { evaluationDoc, makeEnv, seed, statementDoc } from './helpers.mjs';

/**
 * A member suspended in the Discussion app is held here too: the two apps share
 * one database. `suspendedMembers/{uid}` is Discussion's
 * (apps/chat/src/lib/server/suspensions.ts there), and only its server writes it.
 *
 *   c (community) -> g  -> q -> o            a question and its answer
 *                       -> msg -> reply      a message and a side reply to it
 *                 -> g2 -> q2 -> o2
 *   other (another community) -> oq
 */
const HOUR = 60 * 60 * 1000;
const DANA = 'dana';

const TREE = {
	c: { statementType: 'group', parentId: 'top', topParentId: 'c', parents: ['top'], membership: { access: 'openToAll' } },
	g: { statementType: 'group', parentId: 'c', topParentId: 'c', parents: ['top', 'c'] },
	g2: { statementType: 'group', parentId: 'c', topParentId: 'c', parents: ['c'] },
	q: { statementType: 'question', parentId: 'g', topParentId: 'c', parents: ['top', 'c', 'g'] },
	q2: { statementType: 'question', parentId: 'g2', topParentId: 'c', parents: ['c', 'g2'] },
	o: { parentId: 'q', topParentId: 'c', parents: ['top', 'c', 'g', 'q'] },
	o2: { parentId: 'q2', topParentId: 'c', parents: ['c', 'g2', 'q2'] },
	msg: { statementType: 'statement', parentId: 'g', topParentId: 'c', parents: ['c', 'g'] },
	reply: { statementType: 'statement', parentId: 'msg', topParentId: 'c', parents: ['msg'] },
	other: { statementType: 'group', parentId: 'top', topParentId: 'other', parents: [] },
	oq: { statementType: 'question', parentId: 'other', topParentId: 'other', parents: ['other'] },
};

describe('a member suspended in Discussion', () => {
	let env;
	const db = (uid = DANA) => env.authenticatedContext(uid).firestore();
	const make = (id, uid, fields) => statementDoc({ statementId: id, uid, overrides: { accessScope: 'open', ...fields } });

	const under = (parentId) => {
		const { topParentId, parents } = TREE[parentId];

		return { parentId, topParentId, parents: [...parents, parentId] };
	};
	const write = (id, parentId, uid = DANA) => setDoc(doc(db(uid), 'statements', id), make(id, uid, under(parentId)));
	const rate = (statementId, uid = DANA) =>
		setDoc(
			doc(db(uid), 'evaluations', `${uid}--${statementId}`),
			evaluationDoc({ evaluatorId: uid, statementId, overrides: { parentId: TREE[statementId].parentId } }),
		);
	const vote = (parentId, statementId, uid = DANA) =>
		setDoc(doc(db(uid), 'votes', `${uid}--${parentId}`), { userId: uid, parentId, statementId, voteId: `${uid}--${parentId}` });
	const invite = (statementId) =>
		setDoc(doc(db(), 'invitations', `i-${statementId}`), { statementId, pathname: '/x', lastUpdate: 1, number: 7 });
	const suspend = (placeId, until = Date.now() + HOUR, uid = DANA) =>
		seed(env, (store) => setDoc(doc(store, 'suspendedMembers', uid), { uid, until, places: { [placeId]: until } }));

	before(async () => {
		env = await makeEnv('chat-suspensions');
	});
	beforeEach(async () => {
		await env.clearFirestore();
		await seed(env, async (store) => {
			for (const [id, fields] of Object.entries(TREE)) await setDoc(doc(store, 'statements', id), make(id, 'boss', fields));
			// Dana wrote these before being suspended.
			await setDoc(doc(store, 'statements', 'mine'), make('mine', DANA, under('q')));
			await setDoc(doc(store, 'statements', 'elsewhere'), make('elsewhere', DANA, under('oq')));
			await setDoc(doc(store, 'evaluations', `${DANA}--o`), evaluationDoc({ evaluatorId: DANA, statementId: 'o', overrides: { parentId: 'q' } }));
			for (const [uid, id, role] of [[DANA, 'c', 'member'], [DANA, 'g', 'member'], ['boss', 'c', 'admin']]) {
				await setDoc(doc(store, 'statementsSubscribe', `${uid}--${id}`), { userId: uid, statementId: id, role, user: { uid } });
			}
		});
	});
	after(async () => {
		await env?.cleanup();
	});

	describe('who is not suspended', () => {
		it('writes, edits, rates, votes and invites as before', async () => {
			await assertSucceeds(write('n1', 'g'));
			await assertSucceeds(write('n2', 'q'));
			await assertSucceeds(write('n3', 'msg'));
			await assertSucceeds(write('n4', 'reply'));
			await assertSucceeds(updateDoc(doc(db(), 'statements', 'mine'), { statement: 'edited' }));
			for (const id of ['o', 'o2', 'msg', 'reply']) await assertSucceeds(rate(id));
			await assertSucceeds(vote('q', 'o'));
			await assertSucceeds(invite('g'));
		});

		it('is not held by the suspension of someone else', async () => {
			await suspend('g', undefined, 'someone');
			await assertSucceeds(write('n1', 'q'));
		});

		it('writes again once the time is over, though the record is still there', async () => {
			await suspend('g', Date.now() - 1000);
			await assertSucceeds(write('n1', 'q'));
			await assertSucceeds(rate('o'));
			await assertSucceeds(updateDoc(doc(db(), 'statements', 'mine'), { statement: 'edited' }));
		});
	});

	for (const [where, placeId] of [['one group', 'g'], ['the whole community', 'c']]) {
		describe(`suspended in ${where}`, () => {
			beforeEach(() => suspend(placeId));

			for (const parentId of ['g', 'q', 'o', 'msg', 'reply']) {
				it(`writes nothing under ${parentId}`, () => assertFails(write('n', parentId)));
			}
			it('writes nothing by leaving the group out of `parents`', () =>
				assertFails(setDoc(doc(db(), 'statements', 'n'), make('n', DANA, { ...under('q'), parents: ['c', 'q'] }))));
			it('writes nothing under a parent made in the same batch', async () => {
				const store = db();
				const batch = writeBatch(store);
				batch.set(doc(store, 'statements', 'nq'), make('nq', DANA, { ...under('g'), statementType: 'question' }));
				batch.set(doc(store, 'statements', 'no'), make('no', DANA, { parentId: 'nq', topParentId: 'c', parents: ['c', 'nq'] }));
				await assertFails(batch.commit());
			});
			it('edits nothing, not even their own', () =>
				assertFails(updateDoc(doc(db(), 'statements', 'mine'), { statement: 'edited' })));
			it('does not join an answer', () =>
				assertFails(updateDoc(doc(db(), 'statements', 'o'), { joined: [{ uid: DANA }], lastUpdate: 2 })));
			it('moves nothing in from elsewhere', () =>
				assertFails(updateDoc(doc(db(), 'statements', 'elsewhere'), under('q'))));
			it('rates nothing, and changes no rating', async () => {
				await assertFails(rate('msg'));
				await assertFails(rate('reply'));
				await assertFails(rate('o'));
			});
			it('does not vote', () => assertFails(vote('q', 'o')));
			it('does not invite', () => assertFails(invite('g')));

			it('still reads', () => assertSucceeds(getDoc(doc(db(), 'statements', 'o'))));
			it('still deletes their own', async () => {
				await assertSucceeds(deleteDoc(doc(db(), 'statements', 'mine')));
				await assertSucceeds(deleteDoc(doc(db(), 'evaluations', `${DANA}--o`)));
			});
			it('writes on in another community', async () => {
				await assertSucceeds(write('n', 'oq'));
				await assertSucceeds(rate('oq'));
			});
			it('is held also after leaving and joining again', async () => {
				await seed(env, (store) => deleteDoc(doc(store, 'statementsSubscribe', `${DANA}--g`)));
				await assertFails(write('n', 'q'));
			});
		});
	}

	it('suspended in one group, writes on in the other groups', async () => {
		await suspend('g');
		await assertSucceeds(write('n', 'q2'));
		await assertSucceeds(rate('o2'));
	});

	it('suspended in the community, writes in none of its groups', async () => {
		await suspend('c');
		await assertFails(write('n', 'q2'));
		await assertFails(rate('o2'));
	});

	it('over in one group and not in another, writes in the first only', async () => {
		const later = Date.now() + HOUR;
		await seed(env, (store) =>
			setDoc(doc(store, 'suspendedMembers', DANA), { uid: DANA, until: later, places: { g: Date.now() - 1000, g2: later } }),
		);
		await assertSucceeds(write('n', 'q'));
		await assertSucceeds(updateDoc(doc(db(), 'statements', 'mine'), { statement: 'edited' }));
		await assertFails(write('n2', 'q2'));
	});

	it('neither ends nor shortens a suspension, nor suspends anyone', async () => {
		await suspend('g');
		const mine = doc(db(), 'suspendedMembers', DANA);
		await assertFails(deleteDoc(mine));
		await assertFails(updateDoc(mine, { until: 0 }));
		await assertFails(setDoc(doc(db('boss'), 'suspendedMembers', 'someone'), { uid: 'someone', until: Date.now() + HOUR, places: {} }));
	});
});
