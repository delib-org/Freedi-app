import m from 'mithril';
import './styles/global.scss';
import { captureException, initSentry, setSentryUser } from '@/lib/sentry';
import { beginEntry, entryKindOfPath, markEntryStage } from '@/lib/entryTrace';
import { startEntryProgress } from '@/lib/entryProgress';
import { mountBootSplash } from '@/views/Splash';
import {
	requestServiceWorker,
	requestServiceWorkerAfterEntry,
	requestServiceWorkerFromFrontDoor,
} from '@/lib/serviceWorker';
import { warmGooglePopup } from '@/lib/firebase';
import { watchAppVersion } from '@/lib/appVersion';
import { afterLoad } from '@/lib/deferWork';
import { initAuth, waitForAuthReady, isGoogleSignedIn, getUserState } from '@/lib/user';
import { initI18n, loadTeacherWords } from '@/lib/i18n';
import { applySurfaceOf } from '@/lib/surface';
import { withSurface } from '@/lib/surfaceRoutes';
import { mountAccessibilityWidget } from '@/components/AccessibilityWidget';
import { MainHub } from '@/views/MainHub';
import { ClassCode } from '@/views/ClassCode';
import { frontDoorRoute, loginRoute, startDoorScreens } from '@/views/doorRoutes';
import { SeatExchange } from '@/views/seat/SeatExchange';

// The surface of the URL being opened, before anything renders: the page ground
// and the look's font are then already right under the boot splash. Every later
// route change is handled by `withSurface` below.
applySurfaceOf(document.documentElement, window.location.pathname);

markEntryStage('scriptStart');
// A link or a scanned code is an entry from the first byte; a typed code starts its own in ClassCode.
const arrivalKind = entryKindOfPath(window.location.pathname);
if (arrivalKind) {
	beginEntry(arrivalKind);
	startEntryProgress();
	// The font of the student's screens, while the phone waits for the sign-in and the lesson.
	void document.fonts?.load('1em Fredoka', 'אa').catch(() => undefined);
}

initSentry({ holdForEntry: arrivalKind !== null });
// Kicked off before the i18n await below so the auth handshake and the locale
// chunk are in flight together rather than one after the other.
initAuth();
const i18nReady = initI18n();
// The front door is a chunk of its own (views/doorRoutes.ts). On `/` it is asked for now, beside
// the language and auth, so a student who types the code waits no round trip more than before.
if (window.location.pathname === '/') startDoorScreens();

// Service worker: never during a student's entry (lib/serviceWorker.ts). A student route registers
// it when the entry ends; the front door registers it after a quiet while or when a typed entry ends.
// Everything else registers it as soon as the page is idle, as before.
if (arrivalKind) requestServiceWorkerAfterEntry();
else if (window.location.pathname === '/') requestServiceWorkerFromFrontDoor();
else requestServiceWorker();
watchAppVersion();
// The Google sign-in popup is warmed on teacher and login routes only (see `teacherRoute`, Login).
if (arrivalKind === null && window.location.pathname !== '/') warmGooglePopup();

waitForAuthReady().then(() => {
	setSentryUser(getUserState().user?.uid ?? null);
});
m.route.prefix = '';

/** Teacher routes: Google-signed-in only (anonymous goes to /login, which comes
 *  back to the requested path), and the screen's code is fetched only when a
 *  teacher opens it, so the student's first screen carries none of it. */
function teacherRoute(load: () => Promise<m.ComponentTypes>): m.RouteResolver {
	return {
		onmatch(_args, requestedPath: string) {
			// A teacher: the worker and the popup warm-up are wanted from here on, and a link from the front door arrives with no reload.
			requestServiceWorker();
			warmGooglePopup();

			return waitForAuthReady().then(() => {
				if (!isGoogleSignedIn()) {
					m.route.set('/login', { next: requestedPath }, { replace: true });

					return { view: () => null };
				}

				return Promise.all([load(), loadTeacherWords()]).then(([screen]) => screen);
			});
		},
	};
}

/** The feedback tab is not part of the first paint, and the student entry has no room for it. */
function mountFeedbackWhenIdle(): void {
	afterLoad(() => {
		import('@/components/feedback/mountFeedback')
			.then(({ mountFeedback }) => mountFeedback())
			.catch((error: unknown) => {
				captureException(error, { operation: 'feedback.mount' });
			});
	});
}

const root = document.getElementById('app');

// Mount once the active language's dictionary is in hand. Every view calls
// `t()` synchronously during render, so mounting earlier would paint English
// and then swap — and for Hebrew/Arabic/Persian, reflow the whole page. The
// wait is bounded inside `initI18n` and overlaps the auth handshake; the boot
// splash in index.html is what's on screen meanwhile, and it is already showing
// the correct direction.
i18nReady.then(() => {
	markEntryStage('languageReady');
	if (root) mountBootSplash(root);
	// The accessibility widget lives outside Mithril's redraw loop and reads
	// translated aria-labels at construction time.
	mountAccessibilityWidget();
	mountFeedbackWhenIdle();

	if (!root) return;

	const routes: m.RouteDefs = {
		'/c/:code': ClassCode,
		// The personal link from Tables' "My table": exchanged for the seat, then replaced by /m/:mid.
		'/seat/:seatCode': SeatExchange,
		// Unknown paths (the old /q/*, /m/:mid/q/*, /invite) fall to this default route.
		// The two doors: lazy, so a student who scans the QR downloads neither.
		'/': frontDoorRoute,
		'/login': loginRoute,
		// Keyed by the lesson id: a route change from one lesson to another remounts the hub (re-inits).
		'/m/:mid': { render: () => m(MainHub, { key: m.route.param('mid') }) },
		// Teacher routes (classroom). Lazy, so students never download them.
		'/t': teacherRoute(() => import('@/views/teacher/TeacherHome').then((mod) => mod.TeacherHome)),
		// Teacher sign-up: Studio's link to a school (`?school=<id>`), and the bare form.
		'/teach/request': teacherRoute(() =>
			import('@/views/teacher/AccessRequest').then((mod) => mod.AccessRequest),
		),
		// The planning door, the plan, class and start screens come before '/t/:mid...', which would take 'plans' for a lesson id.
		'/t/plans': teacherRoute(() =>
			import('@/views/teacher/PlansHome').then((mod) => mod.PlansHome),
		),
		'/t/plans/:planId': teacherRoute(() =>
			import('@/views/teacher/PlanOverview').then((mod) => mod.PlanOverview),
		),
		'/t/start/:planId': teacherRoute(() =>
			import('@/views/teacher/StartGame').then((mod) => mod.StartGame),
		),
		'/t/classes/:classId': teacherRoute(() =>
			import('@/views/teacher/ClassLessons').then((mod) => mod.ClassLessons),
		),
		'/t/plans/:planId/games/:gameId': teacherRoute(() =>
			import('@/views/teacher/PlanScreen').then((mod) => mod.PlanScreen),
		),
		'/t/:mid': teacherRoute(() =>
			import('@/views/teacher/TeacherConsole').then((mod) => mod.TeacherConsole),
		),
		'/t/:mid/plan': teacherRoute(() =>
			import('@/views/teacher/PlanScreen').then((mod) => mod.PlanScreen),
		),
		'/t/:mid/registration': teacherRoute(() =>
			import('@/views/teacher/RegistrationPage').then((mod) => mod.RegistrationPage),
		),
		'/t/:mid/table/:n': teacherRoute(() =>
			import('@/views/teacher/TableSheet').then((mod) => mod.TableSheet),
		),
		'/t/:mid/screen': teacherRoute(() =>
			import('@/views/teacher/TeacherProjector').then((mod) => mod.TeacherProjector),
		),
	};

	// Each route draws on its surface (`<html data-surface>`, lib/surface.ts).
	m.route(root, '/', withSurface(routes, document.documentElement));
});
