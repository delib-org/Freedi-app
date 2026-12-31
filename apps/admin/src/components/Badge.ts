import m from 'mithril';
import { StatementType } from '@freedi/shared-types';
import { APP_BADGES, APP_LABELS, isPlatformApp } from '../lib/apps';

export type BadgeVariant = 'blue' | 'teal' | 'violet' | 'rose' | 'amber' | 'emerald' | 'gray';

export interface BadgeAttrs {
	text: string;
	variant: BadgeVariant;
}

export const Badge: m.Component<BadgeAttrs> = {
	view(vnode) {
		const { text, variant } = vnode.attrs;

		return m(`.badge.badge--${variant}`, text);
	},
};

const typeColorMap: Record<string, BadgeVariant> = {
	[StatementType.statement]: 'blue',
	[StatementType.option]: 'teal',
	[StatementType.question]: 'violet',
	[StatementType.document]: 'rose',
	[StatementType.group]: 'amber',
	[StatementType.comment]: 'gray',
	[StatementType.paragraph]: 'emerald',
};

export function statementTypeBadge(type: string): m.Children {
	const variant = typeColorMap[type] || 'gray';

	return m(`.badge.badge--${variant}`, type);
}

export function sourceAppBadge(sourceApp?: string, count?: number): m.Children {
	if (!isPlatformApp(sourceApp)) {
		return m('.badge.badge--gray', sourceApp || 'No app tag');
	}

	const label = APP_LABELS[sourceApp];

	return m(
		`.badge.badge--${APP_BADGES[sourceApp]}`,
		count === undefined ? label : `${label} ${count.toLocaleString()}`,
	);
}
