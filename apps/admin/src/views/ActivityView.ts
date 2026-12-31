import m from 'mithril';
import type { PlatformApp } from '@freedi/shared-types';
import { ActivityApps } from '../components/ActivityApps';
import { ActivitySpaces } from '../components/ActivitySpaces';
import { Layout } from '../components/Layout';
import { Spinner } from '../components/Spinner';
import { DEFAULT_PERIOD, PERIODS, periodOf } from '../lib/activity';
import type { ActivityPeriod } from '../lib/activity';
import { isPlatformApp } from '../lib/apps';
import { whenAdmin } from '../lib/auth';
import { clearActivity, getActivityState, loadActivity } from '../state/activity';

const SPACES_ID = 'activity-spaces';

/** The period and the app live in the address, so back and a shared link work. */
function go(period: ActivityPeriod, app: PlatformApp | null): void {
	m.route.set('/activity', {
		...(period !== DEFAULT_PERIOD && { period }),
		...(app && { app }),
	});
}

function showSpaces(): void {
	const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
		? 'auto'
		: 'smooth';
	document.getElementById(SPACES_ID)?.scrollIntoView({ behavior });
}

export function ActivityView(): m.Component {
	let stopAuthGate: (() => void) | null = null;
	let isAllowed = false;
	let requestedDays: number | null = null;

	const load = (): void => {
		const { days } = periodOf(m.route.param('period'));
		requestedDays = days;
		void loadActivity(days);
	};

	return {
		oninit() {
			stopAuthGate = whenAdmin(
				() => {
					isAllowed = true;
					load();
				},
				{
					onLost: () => {
						isAllowed = false;
						clearActivity();
					},
				},
			);
		},

		onupdate() {
			if (isAllowed && periodOf(m.route.param('period')).days !== requestedDays) load();
		},

		onremove() {
			stopAuthGate?.();
		},

		view() {
			const { report, loading, failed } = getActivityState();
			const period = periodOf(m.route.param('period'));
			const appParam = m.route.param('app');
			const app = isPlatformApp(appParam) ? appParam : null;
			// A report of another period may still be on screen; its sentences name its own.
			const shownPeriod = PERIODS.find((entry) => entry.days === report?.days) ?? period;

			return m(Layout, [
				m('.page-header', [
					m('.page-header__row', [
						m('div', [
							m('h1.page-header__title', 'Activity'),
							m(
								'p.page-header__subtitle',
								'Counts what people wrote, rated, voted or signed. Opening a page without acting leaves no trace.',
							),
						]),
						m(
							'.period-toggle',
							{ role: 'group', 'aria-label': 'Period' },
							PERIODS.map(({ id, label }) =>
								m(
									'button.period-toggle__btn[type=button]',
									{
										class: id === period.id ? 'period-toggle__btn--active' : '',
										'aria-pressed': String(id === period.id),
										onclick: () => go(id, app),
									},
									label,
								),
							),
						),
					]),
				]),

				m('.activity-status', { 'aria-live': 'polite' }, [
					failed && m('span.activity-status__error', 'Could not load activity.'),
					loading
						? m('span', 'Loading\u2026')
						: report && m('span', `Updated ${new Date(report.generatedAt).toLocaleTimeString()}`),
					!loading &&
						m(
							'button.activity-filter__clear[type=button]',
							{ onclick: load },
							failed ? 'Try again' : 'Refresh',
						),
					report &&
						m(
							'button.activity-filter__clear.activity-status__jump[type=button]',
							{ onclick: showSpaces },
							'Go to spaces',
						),
				]),

				!report && loading && m(Spinner),

				report &&
					m('.activity-report', { class: loading ? 'activity-report--updating' : '' }, [
						report.isPartial &&
							m(
								'p.activity-table__note',
								'Partial count: there was more activity than one report can read. The numbers are a minimum.',
							),
						m('h2.section-title', 'Apps'),
						m(ActivityApps, {
							report,
							selected: app,
							onSelect: (selected) => {
								go(period.id, selected);
								if (selected) showSpaces();
							},
						}),
						m('h2.section-title', { id: SPACES_ID }, 'Spaces'),
						m(ActivitySpaces, {
							report,
							periodText: shownPeriod.label.toLowerCase(),
							app,
							onShowAll: () => go(period.id, null),
						}),
					]),
			]);
		},
	};
}
