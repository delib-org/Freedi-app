import m from 'mithril';
import { OPENS_ONLY_APPS } from '@freedi/shared-types';
import type { PlatformActivity, PlatformApp } from '@freedi/shared-types';
import { appRows, timeAgo, totalContributions } from '../lib/activity';
import type { AppRow, AppStatus } from '../lib/activity';
import { APP_LABELS } from '../lib/apps';
import { Badge } from './Badge';
import type { BadgeVariant } from './Badge';
import { ShareCell } from './ShareCell';

export interface ActivityAppsAttrs {
	report: PlatformActivity;
	selected: PlatformApp | null;
	onSelect: (app: PlatformApp | null) => void;
}

const STATUS: Record<AppStatus, { text: string; variant: BadgeVariant }> = {
	active: { text: 'Active', variant: 'emerald' },
	quiet: { text: 'Quiet', variant: 'gray' },
	unmeasured: { text: 'Not measured', variant: 'amber' },
};

const DASH = '\u2013';
/** The rest of the contributions are ratings, votes, choices and signatures. */
export const WRITTEN_HINT = 'Statements, answers, needs and proposals';

function numberCells(
	{ status, activity, opens }: AppRow,
	atLeast: string,
	total: number,
): m.Children {
	const isCountedByOpenings = status === 'unmeasured' || opens !== undefined;
	const show = (value = 0): string =>
		isCountedByOpenings ? DASH : `${value ? atLeast : ''}${value.toLocaleString()}`;

	return [
		m('td.activity-table__secondary[data-label=People]', show(activity?.people)),
		m('td.activity-table__secondary[data-label=Written]', show(activity?.written)),
		activity
			? m(ShareCell, { count: activity.contributions, total, atLeast })
			: m('td[data-label=Contributions]', opens ? openedText(opens.opens) : show()),
		m('td.activity-table__secondary[data-label=Spaces]', show(activity?.groups)),
	];
}

const openedText = (times: number): string =>
	`Opened ${times.toLocaleString()} ${times === 1 ? 'time' : 'times'}`;

function lastActiveText({ status, activity, opens }: AppRow): string {
	if (status === 'unmeasured') return DASH;
	const at = activity?.lastActive ?? opens?.lastOpened;

	return at ? timeAgo(at, Date.now()) : 'None in this period';
}

function openingsNote(report: PlatformActivity): string {
	const since = report.opens[0]?.countedSince;
	const reason =
		'Timer and QR save nothing people do, so only how often they are opened is counted';

	return since
		? `${reason}, since ${new Date(since).toLocaleDateString()}.`
		: `${reason}. No opening was counted yet.`;
}

export const ActivityApps: m.Component<ActivityAppsAttrs> = {
	view({ attrs: { report, selected, onSelect } }) {
		const atLeast = report.isPartial ? 'At least ' : '';
		const total = totalContributions(report);

		return m('.data-table.activity-table', [
			m('table', [
				m(
					'thead',
					m('tr', [
						m('th', 'App'),
						m('th', 'Status'),
						m('th', 'Last active'),
						m('th', { title: 'One person can be active in several apps' }, 'People'),
						m('th', { title: WRITTEN_HINT }, 'Written'),
						m('th', { title: 'The share is of all contributions in this period' }, 'Contributions'),
						m('th', 'Spaces'),
					]),
				),
				m(
					'tbody',
					appRows(report).map((row) => {
						const { text, variant } = STATUS[row.status];
						const isSelected = row.app === selected;

						return m(
							'tr',
							{ key: row.app, class: isSelected ? 'activity-table__row--selected' : '' },
							[
								m(
									'td.activity-table__name',
									OPENS_ONLY_APPS.includes(row.app)
										? APP_LABELS[row.app]
										: m(
												'button.activity-table__select[type=button]',
												{
													'aria-pressed': String(isSelected),
													title: `Show only the spaces of ${APP_LABELS[row.app]}`,
													onclick: () => onSelect(isSelected ? null : row.app),
												},
												APP_LABELS[row.app],
											),
								),
								m(
									'td',
									m(Badge, {
										text:
											row.status === 'quiet' && !row.opens && report.isPartial
												? 'Quiet (so far)'
												: text,
										variant,
									}),
								),
								m('td[data-label=Last active]', lastActiveText(row)),
								numberCells(row, atLeast, total),
							],
						);
					}),
				),
			]),
			m('p.activity-table__note', openingsNote(report)),
		]);
	},
};
