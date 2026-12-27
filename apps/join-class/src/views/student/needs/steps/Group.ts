import m from 'mithril';
import { opensGroups } from '@freedi/shared-types';
import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { watchTableRoster } from '../../c2/rosterWatch';
import type { TableRosterWatch } from '../../c2/rosterWatch';
import { NeedsFrame } from '../NeedsFrame';
import { groupCard } from '../groupCard';
import type { NeedsStepAttrs } from '../stepScreen';
import { OpenGroups } from './OpenGroups';

/** Step 4 (S4): the group's name, its table and who sits there. The student gets up and walks. */

/** Longer than any seating takes: the student is told that the teacher sees it. */
export const NO_GROUP_AFTER_MS = 10_000;

interface GroupState {
	roster: TableRosterWatch;
	since: number;
	timer: ReturnType<typeof setTimeout>;
}

function waiting(since: number): m.Vnode {
	const long = Date.now() - since >= NO_GROUP_AFTER_MS;

	return m('.needs-card', { role: 'status', 'data-testid': 'needs-no-group' }, [
		m('p.needs-card__title', t(long ? 'needs.group.none' : 'needs.group.dealing')),
		long ? m('p.needs-card__body', t('needs.group.none_body')) : null,
	]);
}

export const Group: m.Component<NeedsStepAttrs, GroupState> = {
	oninit({ attrs, state }) {
		state.roster = watchTableRoster(attrs.main.statementId);
		state.since = Date.now();
		state.timer = setTimeout(() => m.redraw(), NO_GROUP_AFTER_MS);
	},
	onremove({ state }) {
		state.roster.stop();
		clearTimeout(state.timer);
	},
	view({ attrs: { main, game }, state }) {
		state.roster.sync(classState.mySubscription?.tableId);
		if (opensGroups(game.plan)) return m(OpenGroups, { main, game, roster: state.roster });
		const card = groupCard(game, state.roster, 'needs.group.mine');

		return m(
			NeedsFrame,
			{ game },
			card
				? [
						card,
						m('p.needs-panel', t('needs.group.mixed')),
						m('p.needs-walk', t('needs.group.sit')),
					]
				: waiting(state.since),
		);
	},
};
