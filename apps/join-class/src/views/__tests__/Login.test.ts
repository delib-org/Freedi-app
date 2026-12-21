// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m from 'mithril';

const auth = vi.hoisted(() => ({
	googleSignedIn: false,
	anonymous: true,
	ownsLessons: false,
	signIn: vi.fn<(options: { linkAnonymous: boolean }) => Promise<void>>(),
	warm: vi.fn(),
	capture: vi.fn(),
}));

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key, isRTL: () => true }));
vi.mock('@/lib/user', () => ({
	waitForAuthReady: () => Promise.resolve(),
	isGoogleSignedIn: () => auth.googleSignedIn,
	getUserState: () => ({ user: { uid: 'u1', isAnonymous: auth.anonymous } }),
	signInWithGoogle: auth.signIn,
}));
vi.mock('@/lib/joinSubscriptions', () => ({
	ownsClassLessons: () => Promise.resolve(auth.ownsLessons),
}));
vi.mock('@/lib/firebase', () => ({ warmGooglePopup: auth.warm }));
vi.mock('@/lib/sentry', () => ({ captureException: auth.capture }));
vi.mock('@/views/Splash', () => ({ SplashLoader: { view: () => m('.splash-loader') } }));

import { Login } from '../Login';
import { mountSmoke, type Mounted } from './mountSmoke';

let mounted: Mounted | null = null;
let params: Record<string, string> = {};
const routeSet = vi.fn();

/** Mounts the screen and lets its `oninit` finish (auth, then the lessons check). */
async function open(query: Record<string, string> = {}): Promise<HTMLElement> {
	params = query;
	mounted = mountSmoke(() => m(Login));
	await vi.waitFor(() => {
		m.redraw.sync();
		if (mounted?.root.querySelector('.splash-loader')) throw new Error('still booting');
	});

	return mounted.root;
}

function googleButton(root: HTMLElement): HTMLButtonElement {
	const button = root.querySelector<HTMLButtonElement>('button.door__google');
	if (!button) throw new Error('the Google button is not on the page');

	return button;
}

async function press(root: HTMLElement): Promise<void> {
	googleButton(root).click();
	await vi.waitFor(() => expect(auth.signIn).toHaveBeenCalled());
	await Promise.resolve();
	m.redraw.sync();
}

describe('Login', () => {
	beforeEach(() => {
		auth.googleSignedIn = false;
		auth.anonymous = true;
		auth.ownsLessons = false;
		auth.signIn.mockReset().mockResolvedValue(undefined);
		auth.warm.mockReset();
		auth.capture.mockReset();
		routeSet.mockReset();
		m.route.prefix = '';
		window.history.replaceState(null, '', '/login');
		vi.spyOn(m.route, 'set').mockImplementation(routeSet);
		vi.spyOn(m.route, 'param').mockImplementation(((name: string) => params[name]) as never);
	});

	afterEach(() => {
		mounted?.unmount();
		mounted = null;
		vi.restoreAllMocks();
	});

	it('is the teacher’s door by the same name as the button that leads here, with one action', async () => {
		const root = await open();

		expect(root.querySelectorAll('h1')).toHaveLength(1);
		expect(root.querySelector('h1')?.textContent).toBe('login.title');
		expect(root.querySelector('.door__line')?.textContent).toBe('login.tagline');
		expect(root.querySelectorAll('main.door button')).toHaveLength(1);
		expect(googleButton(root).textContent).toBe('login.google');
		expect(root.querySelectorAll('img[alt="WizCol"]')).toHaveLength(1);
	});

	it('gives a student who came by mistake the way back to the code', async () => {
		const root = await open();

		expect(root.querySelector('.door__alt p')?.textContent).toBe('login.hint');
		expect(root.querySelector('.door__alt a')?.getAttribute('href')).toBe('/');
		expect(root.querySelector('.door__alt a')?.textContent).toBe('login.have_code');
	});

	it('says what a game is in three steps', async () => {
		const root = await open();
		const steps = Array.from(root.querySelectorAll('ol.login-door__steps > li'));

		expect(root.querySelector('.login-door__promise')?.textContent).toBe('front.title');
		expect(steps.map((step) => step.textContent)).toEqual([
			'front.how.1.title',
			'front.how.2.title',
			'front.how.3.title',
		]);
		expect(root.querySelector('ol.login-door__steps')?.getAttribute('aria-label')).toBe(
			'front.how.title',
		);
	});

	it('warms the Google popup before the click', async () => {
		await open();

		expect(auth.warm).toHaveBeenCalled();
	});

	it('sends a teacher who is already signed in straight on', async () => {
		auth.googleSignedIn = true;
		mounted = mountSmoke(() => m(Login));

		await vi.waitFor(() => {
			expect(routeSet).toHaveBeenCalledWith('/t', undefined, { replace: true });
		});
	});

	it('signs in and goes to the teacher home, replacing the sign-in page', async () => {
		const root = await open();

		await press(root);

		expect(auth.signIn).toHaveBeenCalledWith({ linkAnonymous: false });
		await vi.waitFor(() => {
			expect(routeSet).toHaveBeenCalledWith('/t', undefined, { replace: true });
		});
	});

	it('goes back to the screen that asked for the sign-in', async () => {
		const root = await open({ next: '/t/lesson1/plan' });

		await press(root);

		await vi.waitFor(() => {
			expect(routeSet).toHaveBeenCalledWith('/t/lesson1/plan', undefined, { replace: true });
		});
	});

	it.each(['https://evil.example', '//evil.example', 'javascript:alert(1)'])(
		'never follows a next that leaves the app (%s)',
		async (next) => {
			const root = await open({ next });

			await press(root);

			await vi.waitFor(() => {
				expect(routeSet).toHaveBeenCalledWith('/t', undefined, { replace: true });
			});
		},
	);

	it('keeps the lessons of a guest who already made some: the guest account is linked', async () => {
		auth.ownsLessons = true;
		const root = await open();

		await press(root);

		expect(auth.signIn).toHaveBeenCalledWith({ linkAnonymous: true });
	});

	it('is busy while Google answers, and a second press does nothing', async () => {
		let finish: () => void = () => undefined;
		auth.signIn.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
		const root = await open();

		googleButton(root).click();
		m.redraw.sync();

		expect(googleButton(root).disabled).toBe(true);
		expect(googleButton(root).getAttribute('aria-busy')).toBe('true');
		expect(googleButton(root).textContent).toBe('login.signing_in');
		googleButton(root).click();
		expect(auth.signIn).toHaveBeenCalledTimes(1);
		finish();
	});

	it('says so when the sign-in failed, reports it, and can be tried again', async () => {
		auth.signIn.mockRejectedValue(new Error('network'));
		const root = await open();

		await press(root);

		await vi.waitFor(() => {
			m.redraw.sync();
			expect(root.querySelector('[role="alert"]')?.textContent).toBe('login.error.failed');
		});
		expect(auth.capture).toHaveBeenCalledWith(expect.any(Error), {
			operation: 'login.handleGoogle',
			metadata: { linkAnonymous: false },
		});
		expect(googleButton(root).disabled).toBe(false);
		expect(routeSet).not.toHaveBeenCalled();
	});

	it('does not report a Google window the teacher closed', async () => {
		auth.signIn.mockRejectedValue({ code: 'auth/popup-closed-by-user' });
		const root = await open();

		await press(root);

		await vi.waitFor(() => {
			m.redraw.sync();
			expect(root.querySelector('[role="alert"]')).not.toBeNull();
		});
		expect(auth.capture).not.toHaveBeenCalled();
	});

	it('asks for the sign-in in the words of the access request when it came from there', async () => {
		const root = await open({ next: '/teach/request?school=s1' });

		expect(root.querySelector('.door__line')?.textContent).toBe('access.login_line');
	});
});
