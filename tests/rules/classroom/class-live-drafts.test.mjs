import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { get, ref, remove, set, update } from 'firebase/database';

/**
 * Class pen test M-9: RTDB live drafts (database.rules.json). Rules cannot
 * read Firestore, so a question is gated by markers only the server writes:
 * liveDraftGates/{questionId} turns the gate on (and `paused: true` holds all
 * writes), liveDraftMembers/{questionId}/{uid} lets one person in. A question
 * with no gate (Join, the main app, and Class until the server writes the
 * markers) keeps today's rule: anyone signed in. ttl and every timestamp are
 * bounded, so nobody broadcasts "forever" [X6b].
 *
 * Needs the Database emulator. `firebase emulators:exec` announces it in
 * FIREBASE_DATABASE_EMULATOR_HOST; else set DATABASE_EMULATOR_PORT.
 */
const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST
	?? (process.env.DATABASE_EMULATOR_PORT ? `127.0.0.1:${process.env.DATABASE_EMULATOR_PORT}` : null);
// RTDB_RULES_FILE runs this suite against another rules file (e.g. the live one).
const RULES = process.env.RTDB_RULES_FILE ?? new URL('../../../database.rules.json', import.meta.url);

describe('RTDB live drafts (class pen test M-9)', { skip: HOST ? false : 'no Database emulator (FIREBASE_DATABASE_EMULATOR_HOST / DATABASE_EMULATOR_PORT)' }, () => {
	let env;
	const GATED = 'lessonA-ch'; // a lesson's challenge, gated by the server
	const PAUSED = 'lessonP-ch';
	const OPEN = 'join-q1'; // a Join question: no gate
	const S1 = 'u-s1';
	const S2 = 'u-s2';
	const X = 'u-stranger';
	const MIN = 60_000;

	before(async () => {
		const [host, port] = HOST.split(':');
		env = await initializeTestEnvironment({
			projectId: 'demo-freedi-rules-rtdb',
			database: { rules: readFileSync(RULES, 'utf8'), host, port: Number(port) },
		});
		await env.clearDatabase();
		await env.withSecurityRulesDisabled(async (context) => {
			const db = context.database();
			await set(ref(db, `liveDraftGates/${GATED}`), { on: true });
			await set(ref(db, `liveDraftMembers/${GATED}`), { [S1]: true, [S2]: true });
			await set(ref(db, `liveDraftGates/${PAUSED}`), { on: true, paused: true });
			await set(ref(db, `liveDraftMembers/${PAUSED}`), { [S1]: true });
			await set(ref(db, `liveDrafts/${GATED}/${S2}`), draft(S2, 'Noa', Date.now()));
		});
	});
	after(async () => {
		await env?.cleanup();
	});

	const rt = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).database();
	function draft(uid, name, now, extra = {}) {
		return { userId: uid, displayName: name, text: 'typing', lastUpdate: now, ttl: now + 15 * MIN, ...extra };
	}

	describe('a gated lesson question', () => {
		it('[X6] a stranger cannot read the table\'s live typing', async () => {
			await assertFails(get(ref(rt(X), `liveDrafts/${GATED}`)));
		});
		it('[X6e] ...nor its watchers', async () => {
			await assertFails(get(ref(rt(X), `liveDraftWatchers/${GATED}`)));
		});
		it('[X6b] a stranger cannot broadcast into it, under any name', async () => {
			await assertFails(set(ref(rt(X), `liveDrafts/${GATED}/${X}`), draft(X, 'Noa', Date.now())));
		});
		it('[X6d] a stranger cannot react on a member\'s draft', async () => {
			await assertFails(set(ref(rt(X), `liveDrafts/${GATED}/${S2}/reactions/${X}`), { emoji: 'x', displayName: 'Noa', timestamp: Date.now() }));
		});
		it('a member reads, broadcasts, watches, reacts and stops', async () => {
			const now = Date.now();
			await assertSucceeds(get(ref(rt(S1), `liveDrafts/${GATED}`)));
			await assertSucceeds(set(ref(rt(S1), `liveDrafts/${GATED}/${S1}`), draft(S1, 'Dana', now)));
			await assertSucceeds(update(ref(rt(S1), `liveDrafts/${GATED}/${S1}`), { text: 'more', lastUpdate: now, ttl: now + 15 * MIN }));
			await assertSucceeds(set(ref(rt(S1), `liveDraftWatchers/${GATED}/${S1}`), { lastActive: now }));
			await assertSucceeds(set(ref(rt(S1), `liveDrafts/${GATED}/${S2}/reactions/${S1}`), { emoji: 'x', displayName: 'Dana', timestamp: now }));
			await assertSucceeds(remove(ref(rt(S1), `liveDrafts/${GATED}/${S1}`)));
		});
		it('[P7] nobody writes while the server marks the question paused', async () => {
			await assertFails(set(ref(rt(S1), `liveDrafts/${PAUSED}/${S1}`), draft(S1, 'Dana', Date.now())));
		});
		it('the markers are the server\'s alone', async () => {
			await assertFails(set(ref(rt(X), `liveDraftMembers/${GATED}/${X}`), true));
			await assertFails(remove(ref(rt(S1), `liveDraftGates/${GATED}`)));
			await assertFails(get(ref(rt(S1), `liveDraftMembers/${GATED}`)));
		});
	});

	describe('ttl and timestamps are bounded everywhere [X6b]', () => {
		it('refuses a ttl far in the future, or a far-future lastUpdate', async () => {
			const now = Date.now();
			await assertFails(set(ref(rt(S1), `liveDrafts/${OPEN}/${S1}`), draft(S1, 'Dana', now, { ttl: 9e15 })));
			await assertFails(set(ref(rt(S1), `liveDrafts/${OPEN}/${S1}`), draft(S1, 'Dana', now, { lastUpdate: now + 60 * MIN })));
			await assertFails(set(ref(rt(S1), `liveDraftWatchers/${OPEN}/${S1}`), { lastActive: 9e15 }));
		});
		it('Sign\'s live editing sessions too', async () => {
			const now = Date.now();
			await assertFails(set(ref(rt(S1), 'liveEditing/sessions/s1/ttl'), 9e15));
			await assertSucceeds(set(ref(rt(S1), 'liveEditing/sessions/s1/ttl'), now + 15 * MIN));
		});
	});

	describe('a question with no gate keeps today\'s rule (Join, main app)', () => {
		it('anyone signed in reads and broadcasts as themselves; signed out reads nothing', async () => {
			await assertSucceeds(set(ref(rt(X), `liveDrafts/${OPEN}/${X}`), draft(X, 'Guest', Date.now())));
			await assertSucceeds(get(ref(rt(S1), `liveDrafts/${OPEN}`)));
			await assertFails(get(ref(rt(null), `liveDrafts/${OPEN}`)));
			await assertFails(set(ref(rt(X), `liveDrafts/${OPEN}/${S2}`), draft(S2, 'Noa', Date.now())));
		});
	});
});
