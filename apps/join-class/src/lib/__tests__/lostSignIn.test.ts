import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Account = { uid: string; isAnonymous: boolean };

const h = vi.hoisted(() => ({
	auth: { currentUser: null as unknown },
	tell: (_user: unknown): void => undefined,
	signInAnonymously: vi.fn(),
	fbSignOut: vi.fn(),
}));

vi.mock('mithril', () => ({ default: { redraw: vi.fn() } }));
vi.mock('firebase/auth', () => ({ signOut: h.fbSignOut }));
vi.mock('../entryTrace', () => ({ markEntryStage: vi.fn() }));
vi.mock('../firebase', () => ({
	auth: h.auth,
	signInAnonymously: h.signInAnonymously,
	onAuthStateChanged: (_auth: unknown, tell: typeof h.tell) => {
		h.tell = tell;
	},
}));

import { SIGN_IN_AGAIN_MS, ensureUser, initAuth, onUserReplaced, signOut } from '../user';

const student = (uid: string): Account => ({ uid, isAnonymous: true });
const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);

function become(user: Account | null): void {
	h.auth.currentUser = user;
	h.tell(user);
}

/** A phone that lost its student without anybody signing out (FREEDI-APP-48). */
describe('a lost sign-in', () => {
	const replaced = vi.fn();
	let stopListening = (): void => undefined;

	beforeEach(async () => {
		vi.useFakeTimers();
		initAuth();
		h.fbSignOut.mockImplementation(async () => become(null));
		// Whoever the last test left behind goes by a real sign-out, which nothing undoes.
		await signOut();
		vi.clearAllMocks();
		h.signInAnonymously.mockImplementation(async () => {
			become(student('new'));

			return { user: student('new') };
		});
		stopListening = onUserReplaced(replaced);
	});
	afterEach(() => {
		stopListening();
		vi.useRealTimers();
	});

	it('signs the phone in again, and says that it is another student now', async () => {
		become(student('old'));
		become(null);
		await settle();

		expect(h.signInAnonymously).toHaveBeenCalledTimes(1);
		expect(replaced).toHaveBeenCalledTimes(1);
	});

	it('makes one new student, also when a screen asks for a user meanwhile', async () => {
		become(student('old'));
		become(null);
		const user = await ensureUser();

		expect(user.uid).toBe('new');
		expect(h.signInAnonymously).toHaveBeenCalledTimes(1);
	});

	it('tries again when the network is gone', async () => {
		h.signInAnonymously.mockRejectedValueOnce(new Error('auth/network-request-failed'));
		become(student('old'));
		become(null);
		await settle();
		expect(replaced).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(SIGN_IN_AGAIN_MS);
		expect(h.signInAnonymously).toHaveBeenCalledTimes(2);
		expect(replaced).toHaveBeenCalledTimes(1);
	});

	it('leaves a sign-out alone', async () => {
		become(student('old'));
		await signOut();
		await vi.advanceTimersByTimeAsync(SIGN_IN_AGAIN_MS * 2);

		expect(h.signInAnonymously).not.toHaveBeenCalled();
	});

	it('never turns a teacher who was signed out into an anonymous student', async () => {
		become({ uid: 'teacher', isAnonymous: false });
		become(null);
		await vi.advanceTimersByTimeAsync(SIGN_IN_AGAIN_MS * 2);

		expect(h.signInAnonymously).not.toHaveBeenCalled();
	});
});
