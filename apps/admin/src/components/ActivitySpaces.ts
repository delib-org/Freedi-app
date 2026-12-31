import m from 'mithril';
import { PlatformApp } from '@freedi/shared-types';
import type { GroupActivity, PlatformActivity } from '@freedi/shared-types';
import { filterSpaces, spaceKind, spaceUrl, timeAgo, totalContributions } from '../lib/activity';
import type { SpaceSort } from '../lib/activity';
import { APP_LABELS } from '../lib/apps';
import { WRITTEN_HINT } from './ActivityApps';
import { sourceAppBadge } from './Badge';
import { ShareCell } from './ShareCell';

export interface ActivitySpacesAttrs {
	report: PlatformActivity;
	/** "last 7 days", for the sentence of an empty list. */
	periodText: string;
	app: PlatformApp | null;
	onShowAll: () => void;
}

const PAGE_SIZE = 50;

function spaceRow(space: GroupActivity, atLeast: string, total: number): m.Vnode {
	const url = spaceUrl(space);

	return m('tr', { key: space.groupId }, [
		m('td.activity-table__name', { title: space.title }, m('bdi', space.title || 'Untitled')),
		m('td', spaceKind(space)),
		m(
			'td.activity-table__secondary',
			m(
				'.activity-table__badges',
				space.byApp.map(({ app, contributions }) => sourceAppBadge(app, contributions)),
			),
		),
		m('td.activity-table__secondary[data-label=People]', atLeast + space.people.toLocaleString()),
		m('td.activity-table__secondary[data-label=Written]', atLeast + space.written.toLocaleString()),
		m(ShareCell, { count: space.contributions, total, atLeast }),
		m('td[data-label=Last active]', timeAgo(space.lastActive, Date.now())),
		m(
			'td',
			url &&
				m(
					'a.app-link',
					{
						href: url,
						target: '_blank',
						rel: 'noopener',
						'aria-label': `Open ${space.title} in a new tab`,
					},
					'Open',
				),
		),
	]);
}

export function ActivitySpaces(): m.Component<ActivitySpacesAttrs> {
	let search = '';
	let sort: SpaceSort = 'lastActive';
	let shown = PAGE_SIZE;

	return {
		view({ attrs: { report, periodText, app, onShowAll } }) {
			const spaces = filterSpaces(report.groups, { app, search, sort });
			const total = totalContributions(report, app);
			const hidden = report.totalGroups - report.groups.length;

			return m('div', [
				m('.filter-bar.activity-filter', [
					m('input.filter-bar__input[type=search]', {
						placeholder: 'Search by title',
						'aria-label': 'Search spaces by title',
						value: search,
						oninput: (event: InputEvent) => {
							search = (event.target as HTMLInputElement).value;
							shown = PAGE_SIZE;
						},
					}),
					m(
						'select.filter-bar__select',
						{
							'aria-label': 'Sort spaces',
							value: sort,
							onchange: (event: Event) => {
								sort = (event.target as HTMLSelectElement).value as SpaceSort;
							},
						},
						[
							m('option', { value: 'lastActive' }, 'Last active first'),
							m('option', { value: 'contributions' }, 'Most contributions first'),
						],
					),
					m(
						'span.activity-filter__count',
						{ 'aria-live': 'polite' },
						`${spaces.length.toLocaleString()} ${spaces.length === 1 ? 'space' : 'spaces'}${app ? ` in ${APP_LABELS[app]}` : ''}`,
					),
					app &&
						m(
							'button.activity-filter__clear[type=button]',
							{ onclick: onShowAll },
							'Show all apps',
						),
				]),
				hidden > 0 &&
					m(
						'p.activity-table__note',
						`Only the ${report.groups.length} most recent of ${report.totalGroups} spaces are listed.`,
					),
				m('.data-table.activity-table', [
					spaces.length === 0
						? m('.data-table__empty', emptyText(app, search, periodText))
						: m('table', [
								m(
									'thead',
									m('tr', [
										m('th', 'Space'),
										m('th', 'Kind'),
										m(
											'th',
											{ title: 'How many contributions came from each app' },
											'From each app',
										),
										m('th', 'People'),
										m('th', { title: WRITTEN_HINT }, 'Written'),
										m(
											'th',
											{
												title: `The share is of all contributions${app ? ` in ${APP_LABELS[app]}` : ''}`,
											},
											app ? `Contributions in ${APP_LABELS[app]}` : 'Contributions',
										),
										m('th', 'Last active'),
										m('th', ''),
									]),
								),
								m(
									'tbody',
									spaces
										.slice(0, shown)
										.map((space) => spaceRow(space, report.isPartial ? 'At least ' : '', total)),
								),
							]),
				]),
				spaces.length > shown &&
					m(
						'button.activity-filter__clear[type=button]',
						{
							onclick: () => {
								shown += PAGE_SIZE;
							},
						},
						'Show more',
					),
			]);
		},
	};
}

function emptyText(app: PlatformApp | null, search: string, periodText: string): string {
	if (search.trim()) return 'No space has this in its title.';

	return `${app ? APP_LABELS[app] : 'No space'} had ${app ? 'no ' : ''}contributions in the ${periodText}.`;
}
