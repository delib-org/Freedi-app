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
 * WizCol Studio — the process (תהליך) document.
 *
 * `studioProcesses/{organizationId}--{processId}` is written only by the
 * fn_studioProcess* callables. Clients read it: any member of the organization
 * (viewer included), and a system admin. A list is judged on every document the
 * query could return, so it only succeeds with an `organizationId ==` filter.
 */
describe('studioProcesses', () => {
	let env;

	before(async () => {
		env = await makeEnv('studio-process');
	});

	after(async () => {
		await env?.cleanup();
	});

	const SYSADMIN = 'sysadmin-1';
	const OWNER = 'process-owner';
	const ADMIN = 'process-admin';
	const VIEWER = 'process-viewer';
	const STRANGER = 'process-stranger';
	const OTHER_ORG_MEMBER = 'other-org-member';
	const ORG = 'org-1';
	const OTHER_ORG = 'org-2';
	const NOW = 1_700_000_000_000;
	const DOC_ID = `${ORG}--top-1`;
	const OTHER_DOC_ID = `${OTHER_ORG}--top-9`;

	function memberDoc(orgId, uid, role) {
		return {
			memberId: `${orgId}--${uid}`,
			organizationId: orgId,
			userId: uid,
			email: `${uid}@example.com`,
			displayName: uid,
			role,
			addedAt: NOW,
			addedBy: SYSADMIN,
			lastUpdate: NOW,
		};
	}

	function processDoc(orgId, processId) {
		return {
			processDocId: `${orgId}--${processId}`,
			organizationId: orgId,
			processId,
			name: 'Housing',
			goal: 'Agree',
			status: 'planning',
			stages: [],
			activityIds: [],
			createdBy: OWNER,
			createdAt: NOW,
			lastUpdate: NOW,
			version: 1,
		};
	}

	before(async () => {
		await seed(env, async (db) => {
			await setDoc(doc(db, 'usersV2', SYSADMIN), { uid: SYSADMIN, systemAdmin: true });
			await setDoc(doc(db, 'organizationMembers', `${ORG}--${OWNER}`), memberDoc(ORG, OWNER, 'owner'));
			await setDoc(doc(db, 'organizationMembers', `${ORG}--${ADMIN}`), memberDoc(ORG, ADMIN, 'admin'));
			await setDoc(doc(db, 'organizationMembers', `${ORG}--${VIEWER}`), memberDoc(ORG, VIEWER, 'viewer'));
			await setDoc(
				doc(db, 'organizationMembers', `${OTHER_ORG}--${OTHER_ORG_MEMBER}`),
				memberDoc(OTHER_ORG, OTHER_ORG_MEMBER, 'owner'),
			);
			await setDoc(doc(db, 'studioProcesses', DOC_ID), processDoc(ORG, 'top-1'));
			await setDoc(doc(db, 'studioProcesses', OTHER_DOC_ID), processDoc(OTHER_ORG, 'top-9'));
		});
	});

	const dbOf = (uid) => env.authenticatedContext(uid).firestore();
	const listOf = (uid, orgId) =>
		getDocs(query(collection(dbOf(uid), 'studioProcesses'), where('organizationId', '==', orgId)));

	describe('get', () => {
		it('lets an owner, an admin and a viewer read their own organization process', async () => {
			for (const uid of [OWNER, ADMIN, VIEWER]) {
				await assertSucceeds(getDoc(doc(dbOf(uid), 'studioProcesses', DOC_ID)));
			}
		});

		it('lets a system admin read any process', async () => {
			await assertSucceeds(getDoc(doc(dbOf(SYSADMIN), 'studioProcesses', DOC_ID)));
			await assertSucceeds(getDoc(doc(dbOf(SYSADMIN), 'studioProcesses', OTHER_DOC_ID)));
		});

		it('rejects a stranger, a member of another organization and a signed-out visitor', async () => {
			await assertFails(getDoc(doc(dbOf(STRANGER), 'studioProcesses', DOC_ID)));
			await assertFails(getDoc(doc(dbOf(OTHER_ORG_MEMBER), 'studioProcesses', DOC_ID)));
			const unauth = env.unauthenticatedContext().firestore();
			await assertFails(getDoc(doc(unauth, 'studioProcesses', DOC_ID)));
		});

		it('denies a document that does not exist cleanly', async () => {
			await assertFails(getDoc(doc(dbOf(OWNER), 'studioProcesses', `${ORG}--no-such-process`)));
		});
	});

	describe('list', () => {
		it('lets a member list their organization with the organizationId filter', async () => {
			for (const uid of [OWNER, ADMIN, VIEWER]) {
				const snap = await assertSucceeds(listOf(uid, ORG));
				if (snap.docs.length !== 1) throw new Error(`${uid} saw ${snap.docs.length} processes`);
			}
		});

		it('rejects a list with no organizationId filter, even from a member', async () => {
			await assertFails(getDocs(collection(dbOf(OWNER), 'studioProcesses')));
		});

		it('rejects listing an organization the caller does not belong to', async () => {
			await assertFails(listOf(STRANGER, ORG));
			await assertFails(listOf(OTHER_ORG_MEMBER, ORG));
			await assertFails(listOf(OWNER, OTHER_ORG));
		});

		it('rejects a signed-out list', async () => {
			const unauth = env.unauthenticatedContext().firestore();
			await assertFails(
				getDocs(query(collection(unauth, 'studioProcesses'), where('organizationId', '==', ORG))),
			);
		});

		it('lets a system admin list any organization', async () => {
			await assertSucceeds(listOf(SYSADMIN, ORG));
			await assertSucceeds(listOf(SYSADMIN, OTHER_ORG));
		});
	});

	describe('write', () => {
		it('rejects every client write, the organization owner and a system admin included', async () => {
			for (const uid of [OWNER, ADMIN, VIEWER, STRANGER, SYSADMIN]) {
				const db = dbOf(uid);
				await assertFails(updateDoc(doc(db, 'studioProcesses', DOC_ID), { name: 'Renamed' }));
				await assertFails(setDoc(doc(db, 'studioProcesses', `${ORG}--new-one`), processDoc(ORG, 'new-one')));
				await assertFails(deleteDoc(doc(db, 'studioProcesses', DOC_ID)));
			}
		});

		it('rejects a signed-out write', async () => {
			const unauth = env.unauthenticatedContext().firestore();
			await assertFails(setDoc(doc(unauth, 'studioProcesses', `${ORG}--new-one`), processDoc(ORG, 'new-one')));
		});
	});
});
