import m from 'mithril';
import { getUserState, isGoogleSignedIn, signInWithGoogle, waitForAuthReady } from '@/lib/user';
import { ownsClassLessons } from '@/lib/joinSubscriptions';
import { captureException } from '@/lib/sentry';
import { t } from '@/lib/i18n';
import { SplashLoader } from '@/views/Splash';
import { ACCESS_REQUEST_PATH } from '@/lib/accessRequestPath';
import { warmGooglePopup } from '@/lib/firebase';
import { doorSign, doorSky } from '@/views/doorScene';

/**
 * `/login` - teacher sign-in. Google only (IA 13.4): a lesson belongs to the
 * account that created it, and a guest account lives in one browser. Students
 * never sign in. After sign-in the teacher goes back to `?next=`, default `/t`.
 * Beside the sign-in, what a game is in three steps: this is the first screen a
 * new teacher reads.
 */

const DEFAULT_NEXT = '/t';
const STEPS = [1, 2, 3] as const;

let busy = false;
let error: string | null = null;
let booting = true;
/** Decided before the click so the popup opens inside the gesture (see user.ts). */
let linkAnonymous = false;

function nextRoute(): string {
	const params = new URLSearchParams(window.location.search);
	const next = params.get('next') ?? m.route.param('next');
	// Guard against open-redirect: only allow same-origin paths starting with `/`.
	if (typeof next === 'string' && next.startsWith('/') && !next.startsWith('//')) return next;

	return DEFAULT_NEXT;
}

/** Closing Google's window is the teacher's choice, not a fault to report. */
const CLOSED_POPUP_CODES: ReadonlySet<string> = new Set([
	'auth/popup-closed-by-user',
	'auth/cancelled-popup-request',
]);

function closedByTeacher(err: unknown): boolean {
	const code = (err as { code?: unknown } | null)?.code;

	return typeof code === 'string' && CLOSED_POPUP_CODES.has(code);
}

async function handleGoogle(): Promise<void> {
	if (busy) return;
	busy = true;
	error = null;
	m.redraw();
	try {
		await signInWithGoogle({ linkAnonymous });
		// Replaced, so the browser's Back does not bounce off the sign-in page.
		m.route.set(nextRoute(), undefined, { replace: true });
	} catch (err) {
		if (!closedByTeacher(err)) {
			captureException(err, { operation: 'login.handleGoogle', metadata: { linkAnonymous } });
		}
		error = t('login.error.failed');
	} finally {
		busy = false;
		m.redraw();
	}
}

/** Google's own mark; its four colours are tokens (styles/doors/_tokens.scss). */
function googleMark(): m.Vnode {
	return m(
		'svg.door__google-mark',
		{ viewBox: '0 0 48 48', 'aria-hidden': 'true', focusable: 'false' },
		[
			m('path.door__google-red', {
				d: 'M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z',
			}),
			m('path.door__google-blue', {
				d: 'M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z',
			}),
			m('path.door__google-yellow', {
				d: 'M10.5 28.6c-.5-1.5-.7-3-.7-4.6s.3-3.1.8-4.6l-8-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z',
			}),
			m('path.door__google-green', {
				d: 'M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.4-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z',
			}),
		],
	);
}

function signIn(): m.Vnode {
	const lineKey = nextRoute().startsWith(ACCESS_REQUEST_PATH)
		? 'access.login_line'
		: 'login.tagline';

	return m('section.login-door__card', [
		m('h1.door__title', t('login.title')),
		m('p.door__line', t(lineKey)),
		error ? m('p.door__error-title', { role: 'alert' }, error) : null,
		m(
			'button.btn.btn--primary.door__google',
			{
				type: 'button',
				disabled: busy,
				'aria-busy': busy ? 'true' : undefined,
				onclick: handleGoogle,
			},
			[googleMark(), m('span', busy ? t('login.signing_in') : t('login.google'))],
		),
	]);
}

/** The way back for a student who came here by mistake. */
function studentWayBack(): m.Vnode {
	return m('.door__alt', [
		m('p', t('login.hint')),
		m(m.route.Link, { class: 'btn btn--tertiary', href: '/' }, t('login.have_code')),
	]);
}

function howAGameGoes(): m.Vnode {
	return m('section.login-door__how', [
		m('p.login-door__promise', t('front.title')),
		m(
			'ol.login-door__steps',
			{ 'aria-label': t('front.how.title') },
			STEPS.map((step) => m('li.login-door__step', { key: step }, t(`front.how.${step}.title`))),
		),
	]);
}

export const Login: m.Component = {
	async oninit() {
		warmGooglePopup();
		booting = true;
		error = null;
		busy = false;
		linkAnonymous = false;
		await waitForAuthReady();
		if (isGoogleSignedIn()) {
			booting = false;
			m.route.set(nextRoute(), undefined, { replace: true });

			return;
		}
		const user = getUserState().user;
		if (user?.isAnonymous) linkAnonymous = await ownsClassLessons(user.uid);
		booting = false;
		m.redraw();
	},

	view() {
		if (booting) return m(SplashLoader);

		return m('main.door.login-door', [
			doorSky(),
			doorSign(),
			signIn(),
			studentWayBack(),
			howAGameGoes(),
		]);
	},
};
