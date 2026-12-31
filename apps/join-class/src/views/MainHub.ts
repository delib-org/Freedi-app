import m from 'mithril';
import { isClassHome, isHomeId } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { ensureUser } from '@/lib/user';
import {
	loadMainStatement,
	getMainStatement,
	subscribeMainStatement,
	subscribeSubQuestions,
	setFollowLessonLanguage,
} from '@/lib/store';
import { checkAdminStatus, isAdmin, probeAdminSubscription } from '@/lib/admin';
import { prefetchFirstStepChunk } from '@/views/student/prefetchSteps';
import { isNeedsGame } from '@/lib/needs/kind';
import { t } from '@/lib/i18n';
import { beginEntry, cancelEntry, failEntry, markEntryStage } from '@/lib/entryTrace';
import { restartEntryProgress, setEntryHandlers, startEntryProgress } from '@/lib/entryProgress';
import { tryWhileEntering } from '@/lib/tryWhileEntering';
import { SplashLoader } from '@/views/Splash';
import { StudentStage } from '@/views/student/StudentStage';
import { useStudentStage } from '@/views/student/useStudentStage';
import { WizColLockup } from '@/components/WizColLockup';
import type { Unsubscribe } from '@/lib/firebase';

/**
 * `/m/:mid` - the lesson, student side. Only a loader: it fetches the main
 * statement, sends the lesson's teacher to the console (`/t/:mid`, unless
 * `?student=1`), shows "not a lesson" for any other statement, and otherwise
 * renders the student stage.
 */

let loading = true;
let failed = false;
/** The lesson cannot be read (refused or gone for good): not "not a lesson", and not a retry either. */
let unavailable = false;
/** The id is a class or teacher home (teachers only): never a lesson, never loaded. */
let homeId = false;
let mainUnsub: Unsubscribe | null = null;
let subUnsub: Unsubscribe | null = null;
/** Bumped by every init and by removal: an init that wakes up under an older number stops there. */
let generation = 0;
/** Takes the retry and give-up handlers back when the screen is left. */
let releaseHandlers: (() => void) | null = null;

function teardown(): void {
	if (mainUnsub) {
		mainUnsub();
		mainUnsub = null;
	}
	if (subUnsub) {
		subUnsub();
		subUnsub = null;
	}
}

/** The lesson's own teacher belongs on the console, unless previewing as a student. */
function sendsToConsole(main: Statement): boolean {
	return (
		isAdmin() && m.route.param('student') !== '1' && Boolean(main.statementSettings?.lessonPlan)
	);
}

function notALesson(): m.Vnode {
	return m('main.door', [
		m('header.door__header', m(WizColLockup, { className: 'door__logo' })),
		m('h1.door__title', { tabindex: '-1', oncreate: focusHeading }, t('lesson.not_lesson')),
		m(m.route.Link, { class: 'btn btn--primary door__enter', href: '/' }, t('login.have_code')),
	]);
}

/** A lesson that could not be opened: its own words, and a Retry when trying again can help. */
function lessonScreen(messageKey: string, withRetry: boolean): m.Vnode {
	return m('main.door', [
		m('header.door__header', m(WizColLockup, { className: 'door__logo' })),
		m('h1.door__title', { tabindex: '-1', role: 'alert', oncreate: focusHeading }, t(messageKey)),
		withRetry
			? m(
					'button.btn.btn--primary.door__enter',
					{ type: 'button', 'data-testid': 'lesson-retry', onclick: () => void startHub() },
					t('lesson.retry'),
				)
			: m(m.route.Link, { class: 'btn btn--primary door__enter', href: '/' }, t('login.have_code')),
	]);
}

function focusHeading(vnode: m.VnodeDOM): void {
	(vnode.dom as HTMLElement).focus();
}

/** The student's wait is over without a lesson (55 s): this attempt is abandoned and the retry screen shows. */
function giveUpWaiting(): void {
	generation++;
	teardown();
	failed = true;
	loading = false;
	m.redraw();
}

/** The "try again" button of the loading screen: the attempt in flight is dropped, a new one starts. */
function retryWaiting(): void {
	restartEntryProgress();
	void startHub();
}

/** Signs in, reads the lesson and attaches its listeners, or sends its teacher to the console. */
async function enterLesson(mainId: string, stale: () => boolean): Promise<void> {
	await ensureUser();
	if (stale()) return;
	// The admin check needs only the id, so it runs with the lesson read, not after it.
	const adminProbe = probeAdminSubscription(mainId);
	if (loading) await loadMainStatement(mainId);
	if (stale()) return;
	markEntryStage('lessonRead');
	const main = getMainStatement();
	if (main) await checkAdminStatus(mainId, main.creatorId, adminProbe);
	// The screen was left (or the route moved to another lesson) while this waited: attach nothing.
	if (stale()) return;
	if (main && sendsToConsole(main)) {
		cancelEntry();
		m.route.set(`/t/${mainId}`, undefined, { replace: true });

		return;
	}
	teardown();
	mainUnsub = subscribeMainStatement(mainId, () => {
		if (stale()) return;
		unavailable = true;
		cancelEntry();
		m.redraw();
	});
	// A needs game keeps its question on its own doc.
	if (!isNeedsGame(main)) subUnsub = subscribeSubQuestions(mainId);
}

async function startHub(): Promise<void> {
	// An entry (a no-op when one is already running, a new one after a failed attempt).
	beginEntry('link');
	startEntryProgress();
	const mine = ++generation;
	const stale = (): boolean => mine !== generation;
	setFollowLessonLanguage(true);
	failed = false;
	unavailable = false;
	homeId = false;
	const mainId = m.route.param('mid');
	if (!mainId) {
		loading = false;
		m.route.set('/', undefined, { replace: true });

		return;
	}
	if (isHomeId(mainId)) {
		// the rules refuse a student the home anyway; say "not a lesson" without asking
		homeId = true;
		cancelEntry();
		loading = false;
		m.redraw();

		return;
	}
	// A repeat visit finds the same statement in the store: render at once and
	// re-attach the listeners behind it.
	loading = getMainStatement()?.statementId !== mainId;
	if (!loading) m.redraw();
	// The id is known: what the first screen needs is fetched now, not after the reads below.
	// The server clock is not among it: its SDK (35 kB) starts with the lesson's listeners (classState.ts).
	prefetchFirstStepChunk();
	try {
		await tryWhileEntering(() => enterLesson(mainId, stale), stale);
	} catch (err) {
		if (stale()) return;
		console.error('[MainHub] Failed to load:', err);
		if ((err as { code?: unknown } | null)?.code === 'permission-denied') {
			unavailable = true;
			cancelEntry();
		} else {
			failed = true;
			failEntry('error');
		}
	} finally {
		if (!stale()) {
			loading = false;
			m.redraw();
		}
	}
}

export const MainHub: m.Component = {
	oninit() {
		releaseHandlers = setEntryHandlers({ retry: retryWaiting, giveUp: giveUpWaiting });
		void startHub();
	},

	onremove() {
		generation++;
		teardown();
		releaseHandlers?.();
		releaseHandlers = null;
	},

	view() {
		if (homeId) return notALesson();
		if (loading) return m(SplashLoader);
		if (unavailable) return lessonScreen('lesson.unavailable', false);
		if (failed) return lessonScreen('lesson.load_failed', true);

		const main = getMainStatement();
		if (!main?.statementSettings?.lessonPlan || isClassHome(main)) {
			cancelEntry();

			return notALesson();
		}

		if (sendsToConsole(main)) return m(SplashLoader);
		if (useStudentStage(main, isAdmin(), m.route.param('student'))) {
			return m(StudentStage, { main, key: main.statementId });
		}

		return notALesson();
	},
};
