import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { makeEnv, seed, statementDoc } from './helpers.mjs';

/**
 * Join hub: an admin of the MAIN question deletes a sub-question and everything
 * under it (answer, answer paragraph, answer chat message, chat paragraph).
 * The admin is not the creator of any of those documents.
 *
 * Every child copies `childTopParentId(parent)`: the parent's topParentId, or
 * the parent's own id when it has none. So a sub-question under a ROOT main
 * question carries topParentId = main, while one under a NESTED main carries
 * the root's id. The rules' checkTopParentAdmin() looks at that field, which is
 * what these two cases pin down.
 */
const ADMIN = 'user-admin';
const OTHER = 'user-author';

/** Seed a tree under `mainId`; `top` is the topParentId every descendant carries. */
async function seedTree(env, { mainId, top, suffix }) {
	const sub = `sub-${suffix}`;
	const answer = `answer-${suffix}`;
	const para = `para-${suffix}`;
	const chat = `chat-${suffix}`;
	const chatPara = `chatpara-${suffix}`;
	const chain = (...ids) => [top, ...ids];
	await seed(env, async (db) => {
		const put = (id, parentId, parents, type) =>
			setDoc(
				doc(db, 'statements', id),
				statementDoc({
					statementId: id,
					uid: OTHER,
					overrides: {
						parentId,
						topParentId: top,
						parents,
						statementType: type,
						accessScope: 'open',
					},
				}),
			);
		await put(sub, mainId, chain(mainId), 'question');
		await put(answer, sub, chain(mainId, sub), 'option');
		await put(para, answer, chain(mainId, sub, answer), 'paragraph');
		await put(chat, answer, chain(mainId, sub, answer), 'statement');
		await put(chatPara, chat, chain(mainId, sub, answer, chat), 'paragraph');
	});

	return { sub, answer, para, chat, chatPara };
}

async function seedMain(env, { mainId, parentId, topParentId }) {
	await seed(env, async (db) => {
		await setDoc(doc(db, 'statements', mainId), {
			statementId: mainId,
			parentId,
			topParentId,
			parents: topParentId === mainId ? [] : [topParentId],
			accessScope: 'open',
			creatorId: OTHER,
		});
		await setDoc(doc(db, 'statementsSubscribe', `${ADMIN}--${mainId}`), {
			role: 'admin',
			userId: ADMIN,
			statementId: mainId,
		});
	});
}

describe('join hub: admin of the main question deletes a sub-question', () => {
	let env;

	before(async () => {
		env = await makeEnv('join-subquestion-delete');
	});

	after(async () => {
		await env?.cleanup();
	});

	describe('main question is the root (topParentId = main)', () => {
		it('can delete every level, deepest first', async () => {
			await seedMain(env, { mainId: 'main-root', parentId: 'top', topParentId: 'main-root' });
			const ids = await seedTree(env, { mainId: 'main-root', top: 'main-root', suffix: 'r' });
			const db = env.authenticatedContext(ADMIN).firestore();
			for (const id of [ids.chatPara, ids.chat, ids.para, ids.answer, ids.sub]) {
				await assertSucceeds(deleteDoc(doc(db, 'statements', id)));
			}
		});
	});

	describe('main question is nested under a different root', () => {
		let ids;

		before(async () => {
			await seed(env, async (db) => {
				await setDoc(doc(db, 'statements', 'root-1'), {
					statementId: 'root-1',
					parentId: 'top',
					topParentId: 'root-1',
					parents: [],
					accessScope: 'open',
					creatorId: OTHER,
				});
			});
			await seedMain(env, { mainId: 'main-nested', parentId: 'root-1', topParentId: 'root-1' });
			ids = await seedTree(env, { mainId: 'main-nested', top: 'root-1', suffix: 'n' });
		});

		it('can delete the sub-question itself (parent admin branch)', async () => {
			const db = env.authenticatedContext(ADMIN).firestore();
			await assertSucceeds(deleteDoc(doc(db, 'statements', ids.sub)));
		});

		// The answer's parent is the sub-question and its topParentId is the root,
		// so neither checkParentAdmin() nor checkTopParentAdmin() sees the admin.
		for (const level of ['answer', 'para', 'chat', 'chatPara']) {
			it(`is denied deleting the ${level} (admin only of main, not of its parent or root)`, async () => {
				const db = env.authenticatedContext(ADMIN).firestore();
				await assertFails(deleteDoc(doc(db, 'statements', ids[level])));
			});
		}
	});
});
