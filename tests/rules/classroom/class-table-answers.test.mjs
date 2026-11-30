import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { GQ, HOME, L, S1, S2, T, TABLE1, TABLE2, X, dbOf, makeClassWorld, newOption } from './classWorld.mjs';

/**
 * Class pen test M-6: forged table answers. Table answers and proposals are
 * written by the server; the only marked statement a client creates is its
 * table's own question (join-class createTableQuestion), at its own table.
 * Nothing created inside a lesson carries the server's tallies.
 */
describe('table answers and table questions (class pen test M-6)', () => {
	let env;
	before(async () => {
		env = await makeClassWorld('class-table-answers');
	});
	after(async () => {
		await env?.cleanup();
	});

	const create = (uid, id, data) => setDoc(doc(dbOf(env, uid), 'statements', id), data);
	const tableQuestion = (id, uid, tableId, marker = {}) => ({
		...newOption(id, L, uid),
		statementType: 'question',
		parents: [HOME, L],
		statementSettings: { classRole: 'guiding' },
		classTable: { tableId, shared: false, coAuthors: [], ...marker },
	});

	it('[A10] refuses an answer stamped with another table, co-authors and a classmate\'s name', async () => {
		await assertFails(
			create(S1, 'forged1', newOption('forged1', GQ, S1, {
				creator: { uid: S1, displayName: 'Noa' },
				classTable: { tableId: TABLE2, shared: true, coAuthors: [S2] },
			})),
		);
	});

	it('refuses any marked answer from a client, even at the writer\'s own table', async () => {
		await assertFails(create(S1, 'own1', newOption('own1', GQ, S1, { classTable: { tableId: TABLE1, shared: false, coAuthors: [] } })));
	});

	it('[A11] refuses preset consensus or evaluation tallies inside a lesson', async () => {
		await assertFails(create(S1, 'forged4', newOption('forged4', GQ, S1, { consensus: 999 })));
		await assertFails(create(S1, 'forged4b', newOption('forged4b', GQ, S1, { evaluation: { sumEvaluations: 500, numberOfEvaluators: 500 } })));
	});

	it('[X3] refuses a stranger\'s marked answer', async () => {
		await assertFails(
			create(X, 'xans', newOption('xans', GQ, X, {
				creator: { uid: X, displayName: 'Noa' },
				classTable: { tableId: TABLE2, coAuthors: [S2] },
			})),
		);
	});

	it('lets a student create their table\'s own question at their own table (createTableQuestion)', async () => {
		await assertSucceeds(create(S1, 'ownq', tableQuestion('ownq', S1, TABLE1)));
	});

	it('refuses that question at another table, with co-authors, shared, or by a stranger', async () => {
		await assertFails(create(S1, 'ownq2', tableQuestion('ownq2', S1, TABLE2)));
		await assertFails(create(S1, 'ownq3', tableQuestion('ownq3', S1, TABLE1, { coAuthors: [S2] })));
		await assertFails(create(S1, 'ownq4', tableQuestion('ownq4', S1, TABLE1, { shared: true })));
		await assertFails(create(X, 'ownq5', tableQuestion('ownq5', X, TABLE1)));
	});

	it('outside Class nothing changes: an answer with consensus 0 or an official paragraph at 1', async () => {
		await assertSucceeds(create(T, 'mainq', { ...newOption('mainq', 'top', T), statementType: 'question', parentId: 'top', topParentId: 'mainq', parents: ['top'] }));
		await assertSucceeds(create(S1, 'mainopt', { ...newOption('mainopt', 'mainq', S1), topParentId: 'mainq', parents: ['mainq'], consensus: 1 }));
	});
});
