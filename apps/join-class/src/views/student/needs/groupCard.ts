import m from 'mithril';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { groupName, groupOf, membersOf, showsGroupNumber } from '@/lib/needs/groups';
import { getUserState } from '@/lib/user';
import type { TableRosterWatch } from '../c2/rosterWatch';

/** The white card that says who the student sits with and where. Names only: every side is private. */
export function groupCard(
	game: ClassNeedsGame,
	roster: TableRosterWatch,
	titleKey: string,
): m.Children {
	const group = groupOf(game, classState.mySubscription?.tableId);
	if (!group) return null;
	const members = membersOf(classState.table, roster.subs, getUserState().user?.uid);

	return m('section.needs-group', { 'data-testid': 'needs-group' }, [
		m('p.needs-group__title', t(titleKey)),
		m('p.needs-group__name', { role: 'status' }, groupName(group.nameIndex)),
		showsGroupNumber(game) ? m('p.needs-group__table', t('table.number', { n: group.n })) : null,
		roster.ready
			? m(
					'ul.needs-group__members',
					members.map(({ uid, name, isMe }) =>
						m('li', { key: uid }, [
							m('span', { dir: 'auto' }, name),
							isMe ? ` ${t('table.you')}` : null,
						]),
					),
				)
			: null,
	]);
}
