import m from 'mithril';
import { ENTRY_BY, NEEDS_PART, isReturned } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassTable } from '@freedi/shared-types';
import '@/styles/needs/check.scss';
import { t } from '@/lib/i18n';
import { partAt } from '@/lib/needs/gameState';
import { groupName } from '@/lib/needs/groups';
import { watchGroupProposal } from '@/lib/needs/myDocs';
import type { Mine } from '@/lib/needs/myDocs';
import { sentText } from '@/lib/needs/proposalView';
import { NeedsFrame } from '../NeedsFrame';
import { priorityList } from '../priorityList';
import type { NeedsStepAttrs } from '../stepScreen';
import { WriteProposal } from './WriteProposal';

/**
 * While the teacher reads (IA needs-after-doron 2.4): the group's own proposal, the class's
 * needs and something to think about. A group whose proposal she sent back writes again.
 */

export interface CheckWaitAttrs extends NeedsStepAttrs {
	table: ClassTable;
}

export const CheckWait: m.Component<CheckWaitAttrs, { proposal: Mine<ClassGroupProposal> }> = {
	oninit({ attrs: { table }, state }) {
		state.proposal = watchGroupProposal(table.tableId);
	},
	onremove({ state }) {
		state.proposal.stop();
	},
	view({ attrs, state }) {
		const { game, table } = attrs;
		const proposal = state.proposal.value;
		// The entry check returns a text too, and its group may fix it the same way.
		const isBack = Boolean(proposal && isReturned(proposal));
		if (isBack && partAt(game)?.key === NEEDS_PART.teacherRead) {
			const byHer = proposal?.entry?.by === ENTRY_BY.teacher;

			return [m(WriteProposal, { ...attrs, key: byHer ? 'returned' : 'not-yet', table })];
		}
		const text = sentText(proposal);

		return [
			m(NeedsFrame, { key: 'wait', game }, [
				m(
					'.needs-card',
					{ role: 'status', 'data-testid': 'rate-wait' },
					m('p.needs-card__title', t('needs.check.wait')),
				),
				text
					? m('section.needs-check-own', { 'data-testid': 'check-own' }, [
							m(
								'h2.needs-check-own__title',
								t('needs.ours.title', { group: groupName(table.nameIndex ?? 0) }),
							),
							m('p.needs-check-own__text', { dir: 'auto' }, text),
						])
					: null,
				priorityList({ needs: game.needs }),
				// Without a proposal there is nothing to compare the needs with.
				text ? m('p.needs-lead', t('needs.check.meanwhile')) : null,
			]),
		];
	},
};
