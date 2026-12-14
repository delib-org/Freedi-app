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
import { checkAdminStatus, isAdmin } from '@/lib/admin';
import { t } from '@/lib/i18n';
import { SplashLoader } from '@/views/Splash';
import { StudentStage } from '@/views/student/StudentStage';
import { useStudentStage } from '@/views/student/useStudentStage';
import { BrandLogo } from '@/components/BrandLogo';
import type { Unsubscribe } from '@/lib/firebase';
import '@/styles/lesson-layer.scss';
import { studentPageKey, teacherTwinOf } from '@/lib/classroom/estimateRoutes';
import type { StudentPage } from '@/lib/classroom/estimateRoutes';
import { restoreStudentPlace } from '@/lib/classroom/estimateReturn';
import { StudentPageHost } from '@/views/estimate/StudentPageHost';

/**
 * `/m/:mid` - the lesson, student side. Only a loader: it fetches the main
 * statement, sends the lesson's teacher to the console (`/t/:mid`, unless
 * `?student=1`), shows "not a lesson" for any other statement, and otherwise
 * renders the student stage.
 *
 * The same hub serves the estimate pages (`/m/:mid/estimate/...`, `/m/:mid/model/...`,
 * docs/ia/join-class-impact-estimate.md 7): the page is drawn OVER the stage, which
 * stays mounted under it, so "back to the lesson" finds the same cards, in the same
 * order, at the same scroll offset.
 */

export interface MainHubAttrs {
	/** An estimate page open over the lesson; absent on `/m/:mid`. */
	page?: StudentPage;
}

/** A page was open at the last draw: when it closes, the student's place is restored. */
let pageWasOpen = false;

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
		m('header.door__header', m(BrandLogo, { size: 48, className: 'door__logo' })),
		m('h1.door__title', { tabindex: '-1', oncreate: focusHeading }, t('lesson.not_lesson')),
		m(m.route.Link, { class: 'btn btn--primary door__enter', href: '/' }, t('login.have_code')),
	]);
}

/** A lesson that could not be opened: its own words, and a Retry when trying again can help. */
function lessonScreen(messageKey: string, withRetry: boolean): m.Vnode {
	return m('main.door', [
		m('header.door__header', m(BrandLogo, { size: 48, className: 'door__logo' })),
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

async function startHub(): Promise<void> {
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
		loading = false;
		m.redraw();

		return;
	}
	// A repeat visit finds the same statement in the store: render at once and
	// re-attach the listeners behind it.
	loading = getMainStatement()?.statementId !== mainId;
	if (!loading) m.redraw();
	try {
		await ensureUser();
		if (stale()) return;
		if (loading) await loadMainStatement(mainId);
		if (stale()) return;
		const main = getMainStatement();
		if (main) await checkAdminStatus(mainId, main.creatorId);
		// The screen was left (or the route moved to another lesson) while this waited: attach nothing.
		if (stale()) return;
		if (main && sendsToConsole(main)) {
			// Her own look and her own back path: `/m/:mid/estimate/...` goes to its `/t` twin.
			m.route.set(teacherTwinOf(m.route.get() || `/m/${mainId}`), undefined, { replace: true });

			return;
		}
		teardown();
		mainUnsub = subscribeMainStatement(mainId, () => {
			if (stale()) return;
			unavailable = true;
			m.redraw();
		});
		subUnsub = subscribeSubQuestions(mainId);
	} catch (err) {
		if (stale()) return;
		console.error('[MainHub] Failed to load:', err);
		if ((err as { code?: unknown } | null)?.code === 'permission-denied') unavailable = true;
		else failed = true;
	} finally {
		if (!stale()) {
			loading = false;
			m.redraw();
		}
	}
}

/** The stage, and over it the page when one is open. Keyed, so the stage is never remounted by a page. */
function stageWithPage(main: Statement, page: StudentPage | undefined): m.Children {
	const stage = m(
		'.lesson-layer',
		{ key: 'stage', class: page ? 'lesson-layer--under' : '' },
		m(StudentStage, { main, key: main.statementId }),
	);
	if (!page) return [stage];

	return [stage, m(StudentPageHost, { key: `page:${studentPageKey(page)}`, main, page })];
}

export const MainHub: m.Component<MainHubAttrs> = {
	oninit() {
		pageWasOpen = false;
		void startHub();
	},

	onupdate({ attrs }) {
		const open = attrs.page !== undefined;
		if (pageWasOpen && !open) restoreStudentPlace();
		pageWasOpen = open;
	},

	onremove() {
		generation++;
		teardown();
	},

	view({ attrs }) {
		if (homeId) return notALesson();
		if (loading) return m(SplashLoader);
		if (unavailable) return lessonScreen('lesson.unavailable', false);
		if (failed) return lessonScreen('lesson.load_failed', true);

		const main = getMainStatement();
		if (!main?.statementSettings?.lessonPlan || isClassHome(main)) return notALesson();

		if (sendsToConsole(main)) return m(SplashLoader);
		if (useStudentStage(main, isAdmin(), m.route.param('student'))) {
			return stageWithPage(main, attrs.page);
		}

		return notALesson();
	},
};
