import m from 'mithril';
import { NEEDS_STEP_KEY, opensGroups } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { stepAt } from '@/lib/needs/gameState';

/**
 * Step 4 on the stage where the students open the groups: what to do, and how many are still
 * without a group. A number, never names, and no group's code.
 */

export const isOpeningGroups = (game: ClassNeedsGame): boolean =>
	opensGroups(game.plan) && stepAt(game)?.key === NEEDS_STEP_KEY.tables;

export function openGroupsHeading(game: ClassNeedsGame): m.Vnode {
	return m('.needs-groups-heading', [
		m('p.needs-question', t('needs.stage.open_groups')),
		m('p.needs-line', t('needs.stage.group_size', { n: game.plan.rules.tableSize })),
	]);
}

/** `count` is null while the roster is read. */
export function noGroupYet(count: number | null): m.Children {
	if (count === 0) return null;

	return m(
		'p.needs-line.needs-groups__none',
		{ 'data-testid': 'needs-unseated' },
		t('needs.stage.none_count', { n: count ?? '…' }),
	);
}
