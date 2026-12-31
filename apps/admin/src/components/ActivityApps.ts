import m from 'mithril';
import type { PlatformActivity, PlatformApp } from '@freedi/shared-types';
import { appRows, timeAgo } from '../lib/activity';
import type { AppRow, AppStatus } from '../lib/activity';
import { APP_LABELS } from '../lib/apps';
import { Badge } from './Badge';
import type { BadgeVariant } from './Badge';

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

function numberCells({ status, activity }: AppRow, atLeast: string): m.Children {
	const show = (value: number | undefined): string => {
		if (status === 'unmeasured') return DASH;

		return `${value ? atLeast : ''}${(value ?? 0).toLocaleString()}`;
	};

	return [
		m('td.activity-table__secondary[data-label=People]', show(activity?.people)),
		m('td[data-label=Contributions]', show(activity?.contributions)),
		m('td.activity-table__secondary[data-label=Spaces]', show(activity?.groups)),
	];
}

function lastActiveText({ status, activity }: AppRow): string {
	if (status === 'unmeasured') return DASH;

	return activity ? timeAgo(activity.lastActive, Date.now()) : 'None in this period';
}

export const ActivityApps: m.Component<ActivityAppsAttrs> = {
	view({ attrs: { report, selected, onSelect } }) {
		const atLeast = report.isPartial ? 'At least ' : '';

		return m('.data-table.activity-table', [
			m('table', [
				m(
					'thead',
					m('tr', [
						m('th', 'App'),
						m('th', 'Status'),
						m('th', 'Last active'),
						m('th', { title: 'One person can be active in several apps' }, 'People'),
						m('th', 'Contributions'),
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
									row.status === 'unmeasured'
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
										text: row.status === 'quiet' && report.isPartial ? 'Quiet (so far)' : text,
										variant,
									}),
								),
								m('td[data-label=Last active]', lastActiveText(row)),
								numberCells(row, atLeast),
							],
						);
					}),
				),
			]),
			m(
				'p.activity-table__note',
				'Flow, QR and Timer save nothing to the database, so their use cannot be counted.',
			),
		]);
	},
};
