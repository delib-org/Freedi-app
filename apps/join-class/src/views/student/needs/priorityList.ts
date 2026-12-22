import m from 'mithril';
import type { ClassNeed } from '@freedi/shared-types';
import '@/styles/needs/priority.scss';
import { t } from '@/lib/i18n';
import { byPriority } from '@/lib/needs/priority';

/**
 * The class's needs, the most important first, for a group that looks for a solution. The number
 * is the place in the class's order, the same as on the big screen at this step.
 */

export interface PriorityListAttrs {
	needs: readonly ClassNeed[];
	/** The needs the group's text answers; absent before a check of this text. */
	answered?: readonly ClassNeed[];
}

function row(need: ClassNeed, index: number, answered: PriorityListAttrs['answered']): m.Vnode {
	const yes = answered?.includes(need) ?? false;

	return m(
		'li.needs-priority__row',
		{
			key: need.needId,
			class: yes ? 'needs-priority__row--yes' : '',
			'data-testid': 'priority-need',
		},
		[
			m('span.needs-priority__place', { 'aria-hidden': 'true' }, String(index + 1)),
			m('span.needs-priority__text', { dir: 'auto' }, need.text),
			answered
				? m('span.needs-priority__mark', t(yes ? 'needs.ours.yes' : 'needs.ours.not_yet'))
				: null,
		],
	);
}

export function priorityList({ needs, answered }: PriorityListAttrs): m.Children {
	if (needs.length === 0) return null;

	return m('.needs-priority', { 'data-testid': 'needs-priority' }, [
		m('h2.needs-priority__title', t('needs.priority.title')),
		m(
			'ol.needs-priority__rows',
			byPriority(needs).map((need, i) => row(need, i, answered)),
		),
	]);
}
