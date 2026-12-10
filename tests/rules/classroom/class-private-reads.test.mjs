import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, documentId, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { CH, GQ, HOME, L, LS, P1, S1, T, X, dbOf, makeClassWorld } from './classWorld.mjs';

/**
 * Class pen test H-1 (stage 2 of private-level reads): a class home is
 * private (accessScope = its own id), and no one outside it lists it or what
 * is stamped with it. Class itself keeps working: the queries below are the
 * ones apps/join-class sends (c3Data listenClassOptions, lesson.ts, store.ts,
 * introData, optionsListener, replies, classSizeApi, projectorData,
 * joinSubscriptions).
 */
describe('Class under stage-2 statement reads (class pen test H-1)', () => {
	let env;
	before(async () => {
		env = await makeClassWorld('class-private-reads');
	});
	after(async () => {
		await env?.cleanup();
	});

	const statements = (uid) => collection(dbOf(env, uid), 'statements');

	describe('outsiders', () => {
		for (const [label, uid] of [['signed out', null], ['a stranger', X]]) {
			it(`${label}: cannot list a home's scope, the home's tree, or scan the collection [U2b, U2e]`, async () => {
				await assertFails(getDocs(query(statements(uid), where('accessScope', '==', HOME))));
				await assertFails(getDocs(query(statements(uid), where('topParentId', '==', HOME))));
				await assertFails(getDocs(query(statements(uid), where('parentId', '==', HOME))));
				await assertFails(getDocs(query(statements(uid), limit(50))));
				await assertFails(getDoc(doc(dbOf(env, uid), 'statements', HOME)));
			});

			it(`${label}: cannot list a lesson stamped with its own scope`, async () => {
				await assertFails(getDocs(query(statements(uid), where('accessScope', '==', LS))));
			});
		}
	});

	describe('a student (anonymous, member of the lesson)', () => {
		for (const lessonId of [L, LS]) {
			it(`runs every Class query on lesson ${lessonId}`, async () => {
				const s = statements(S1);
				const scopes = ['open', lessonId];
				await assertSucceeds(getDocs(query(s, where('parents', 'array-contains', lessonId), where('accessScope', 'in', scopes), where('statementType', '==', 'option'))));
				await assertSucceeds(getDocs(query(s, where('parentId', '==', lessonId), where('accessScope', 'in', scopes), where('statementType', '==', 'question'))));
				await assertSucceeds(getDocs(query(s, where('parentId', '==', lessonId), where('statementType', '==', 'paragraph'))));
				await assertSucceeds(getDocs(query(s, where('parents', 'array-contains', lessonId), where('accessScope', 'in', scopes), where('classReply.proposalCreatorId', '==', S1))));
				await assertSucceeds(getDocs(query(s, where('parents', 'array-contains', lessonId), where('accessScope', 'in', scopes), where('statementType', '==', 'statement'))));
				await assertSucceeds(getDocs(query(s, where(documentId(), 'in', [lessonId]))));
				await assertSucceeds(getDoc(doc(dbOf(env, S1), 'statements', lessonId)));
			});
		}

		it('reads the options of a question and the replies of a proposal', async () => {
			const s = statements(S1);
			await assertSucceeds(getDocs(query(s, where('parentId', '==', CH), where('statementType', '==', 'option'))));
			await assertSucceeds(getDocs(query(s, where('parentId', '==', GQ), where('statementType', '==', 'option'))));
			await assertSucceeds(getDocs(query(s, where('parentId', '==', P1), where('statementType', '==', 'statement'))));
		});

		it('does not read the class home', async () => {
			await assertFails(getDocs(query(statements(S1), where('accessScope', '==', HOME))));
			await assertFails(getDoc(doc(dbOf(env, S1), 'statements', HOME)));
		});
	});

	describe('the teacher', () => {
		it('reads their home, its tree and their lessons', async () => {
			const s = statements(T);
			await assertSucceeds(getDoc(doc(dbOf(env, T), 'statements', HOME)));
			await assertSucceeds(getDocs(query(s, where('accessScope', '==', HOME))));
			await assertSucceeds(getDocs(query(s, where('parentId', '==', HOME))));
			await assertSucceeds(getDocs(query(s, where('topParentId', '==', HOME))));
			await assertSucceeds(getDocs(query(s, where('accessScope', '==', LS))));
			await assertSucceeds(getDocs(query(s, where('parentId', '==', L), where('accessScope', 'in', ['open', L]), where('statementType', '==', 'question'))));
		});
	});
});
