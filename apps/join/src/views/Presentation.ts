import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import { ensureUser } from '@/lib/user';
import {
	loadMainStatement,
	getMainStatement,
	getSubQuestions,
	subscribeMainStatement,
	subscribeSubQuestions,
	setOptionFlag,
	applyThemeStyleToDOM,
} from '@/lib/store';
import { checkAdminStatus, isAdmin } from '@/lib/admin';
import { t } from '@/lib/i18n';
import { logError } from '@/lib/logError';
import { PROJECTOR_THEME_ATTRIBUTE, setThemeOverride } from '@/lib/theme';
import { createPresentationFeed } from '@/lib/presentationFeed';
import type { PresentationFeed, WallItem } from '@/lib/presentationFeed';
import { captureFlipPositions, playFlipAnimation } from '@/lib/flipAnimate';
import { QRShare } from '@/components/QRShare';
import { SplashLoader } from '@/views/Splash';
import type { Unsubscribe } from '@/lib/firebase';

let loading = true;
let error: string | null = null;
let forbidden = false;
let mainId = '';
let mainUnsub: Unsubscribe | null = null;
let subUnsub: Unsubscribe | null = null;
let feed: PresentationFeed | null = null;
let wakeLock: WakeLockSentinel | null = null;
let flipBefore: Map<string, DOMRect> | null = null;

const ARROW_PATH = 'M5 12h13m-5-6 6 6-6 6';

function visibleQuestions(): Statement[] {
	return getSubQuestions().filter((q) => q.hide !== true);
}

function syncQuestions(): void {
	feed?.setQuestions(visibleQuestions());
}

function exit(): void {
	const fromApp = (window.history.state as { fromApp?: boolean } | null)?.fromApp === true;
	if (fromApp) {
		window.history.back();

		return;
	}
	m.route.set(`/m/${mainId}`);
}

function onKeydown(e: KeyboardEvent): void {
	if (e.key !== 'Escape') return;
	// The QR overlay closes first; a second Esc leaves the screen.
	if (document.querySelector('.qr-share__presenter')) return;
	exit();
}

async function requestWakeLock(): Promise<void> {
	if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
	try {
		wakeLock = await navigator.wakeLock.request('screen');
	} catch (err) {
		logError(err, { operation: 'Presentation.requestWakeLock', statementId: mainId });
	}
}

function onVisibility(): void {
	if (document.visibilityState === 'visible' && wakeLock === null) void requestWakeLock();
}

function releaseWakeLock(): void {
	const lock = wakeLock;
	wakeLock = null;
	if (lock) {
		void lock.release().catch((err: unknown) => {
			logError(err, { operation: 'Presentation.releaseWakeLock', statementId: mainId });
		});
	}
}

function goFullscreen(): void {
	if (document.fullscreenElement) {
		void document.exitFullscreen();

		return;
	}
	void document.documentElement.requestFullscreen().catch((err: unknown) => {
		logError(err, { operation: 'Presentation.fullscreen', statementId: mainId });
	});
}

function hideItem(item: WallItem): void {
	void setOptionFlag(item.optionId, 'hide', true).catch((err: unknown) => {
		logError(err, { operation: 'Presentation.hideItem', statementId: item.optionId });
	});
}

function arrowIcon(): m.Vnode {
	return m(
		'svg.presentation__arrow',
		{ viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
		m('path', { d: ARROW_PATH }),
	);
}

function renderItem(item: WallItem): m.Vnode {
	return m(
		'li.presentation__item',
		{
			key: item.optionId,
			'data-flip-id': item.optionId,
			class: item.isNew ? 'presentation__item--new' : '',
			'aria-label': t('presentation.itemAria', {
				question: item.questionTitle,
				suggestion: item.text,
			}),
		},
		[
			m('span.presentation__mark', { 'aria-hidden': 'true' }),
			m('.presentation__line', [
				m('span.presentation__question', { dir: 'auto' }, item.questionTitle),
				arrowIcon(),
				m('span.presentation__suggestion', { dir: 'auto' }, item.text),
			]),
			m(
				'button.presentation__hide',
				{
					type: 'button',
					onclick: () => hideItem(item),
				},
				t('admin.hide'),
			),
		],
	);
}

function renderFeed(items: WallItem[], hasQuestions: boolean): m.Vnode {
	if (!hasQuestions) {
		return m('p.presentation__empty', t('mainHub.empty'));
	}
	if (items.length === 0) {
		return m('p.presentation__empty', t('presentation.empty'));
	}

	return m(
		'ul.presentation__feed',
		{
			role: 'list',
			'aria-label': t('presentation.feedAria'),
			onbeforeupdate: (vnode: m.VnodeDOM) => {
				flipBefore = captureFlipPositions(vnode.dom as HTMLElement);
			},
			onupdate: (vnode: m.VnodeDOM) => {
				if (flipBefore) playFlipAnimation(vnode.dom as HTMLElement, flipBefore);
				flipBefore = null;
			},
		},
		items.map(renderItem),
	);
}

function renderHeader(main: Statement, questions: Statement[]): m.Vnode {
	const count = questions.reduce((sum, q) => sum + (q.numberOfOptions ?? 0), 0);
	const counterKey = count === 1 ? 'presentation.counter' : 'presentation.counter_plural';

	return m('header.presentation__header', [
		m('h1.presentation__title', { dir: 'auto' }, main.statement),
		m('p.presentation__counter', { 'aria-live': 'off' }, t(counterKey, { count })),
		m(QRShare, {
			url: `${window.location.origin}/m/${mainId}`,
			title: main.statement,
			label: t('presentation.qr.label'),
			hideActions: true,
		}),
		m('.presentation__actions', [
			m(
				'button.btn.btn--secondary.btn--small.presentation__action',
				{ type: 'button', onclick: goFullscreen },
				t('presentation.fullscreen'),
			),
			m(
				'button.btn.btn--secondary.btn--small.presentation__action',
				{ type: 'button', 'aria-label': t('presentation.exitAria'), onclick: exit },
				t('presentation.exit'),
			),
		]),
	]);
}

export const Presentation: m.Component = {
	async oninit() {
		error = null;
		forbidden = false;
		loading = true;
		mainId = m.route.param('mid') ?? '';

		// Pin the projector look whatever the hub's own theme says.
		setThemeOverride(PROJECTOR_THEME_ATTRIBUTE);
		applyThemeStyleToDOM();
		window.addEventListener('keydown', onKeydown);
		document.addEventListener('visibilitychange', onVisibility);

		if (!mainId) {
			error = t('solutions.error.no_id');
			loading = false;
			m.redraw();

			return;
		}

		try {
			await ensureUser();
			await loadMainStatement(mainId);
			const main = getMainStatement();
			if (main) {
				// Admin status first, as MainHub does: a cold deep link must not
				// let "follow me" redirect the facilitator's own screen away.
				await checkAdminStatus(mainId, main.creatorId);
				if (isAdmin()) {
					mainUnsub = subscribeMainStatement(mainId);
					subUnsub = subscribeSubQuestions(mainId);
					feed = createPresentationFeed(() => m.redraw());
					syncQuestions();
					void requestWakeLock();
				} else {
					forbidden = true;
				}
			}
		} catch (err) {
			logError(err, { operation: 'Presentation.oninit', statementId: mainId });
			error = t('solutions.error.failed');
		} finally {
			loading = false;
			m.redraw();
		}
	},

	onbeforeupdate() {
		// Question list / titles come from the hub subscription; keep the
		// feed's listeners in step with it (memoised on the id set).
		syncQuestions();
	},

	onremove() {
		window.removeEventListener('keydown', onKeydown);
		document.removeEventListener('visibilitychange', onVisibility);
		mainUnsub?.();
		subUnsub?.();
		mainUnsub = null;
		subUnsub = null;
		feed?.destroy();
		feed = null;
		releaseWakeLock();
		setThemeOverride(null);
		applyThemeStyleToDOM();
	},

	view() {
		if (loading) return m(SplashLoader);
		if (error) return m('.presentation', m('p.presentation__empty', error));

		const main = getMainStatement();
		if (!main)
			return m('.presentation', m('p.presentation__empty', t('solutions.error.not_found')));

		if (forbidden) {
			return m('.presentation', [
				m('p.presentation__empty', t('presentation.noPermission')),
				m(
					'button.btn.btn--primary.presentation__action',
					{ type: 'button', onclick: () => m.route.set(`/m/${mainId}`) },
					t('presentation.backToHub'),
				),
			]);
		}

		const questions = visibleQuestions();

		return m('.presentation', [
			renderHeader(main, questions),
			renderFeed(feed?.getWall() ?? [], questions.length > 0),
		]);
	},
};
