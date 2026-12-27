import m from 'mithril';
import type { ClassNeedsGame, GameGroup } from '@freedi/shared-types';
import '@/styles/needs/class-results.scss';
import { NeedsAnswered } from '@/components/needs/NeedsAnswered';
import { t } from '@/lib/i18n';
import { groupName } from '@/lib/needs/groups';
import { proposalOf } from '@/lib/needs/groupProposals';
import { answeredIds, sentText } from '@/lib/needs/proposalView';
import { memberNames } from './groupMembers';
import { Sheet, sheetClose, sheetTitle } from './Sheet';

/**
 * At the results only: every group's proposal, opened one by one. Until the comparison ended
 * nothing on the big screen links a group to its proposal (ProposalStage.ts). A hidden
 * proposal is not here.
 */

const TITLE_ID = 'needs-all-proposals-title';

const shownGroups = ({ groups }: ClassNeedsGame): GameGroup[] =>
	groups.filter(({ tableId }) => {
		const proposal = proposalOf(tableId);

		return proposal?.sent !== undefined && proposal.hiddenAt === undefined;
	});

function answers(game: ClassNeedsGame, tableId: string): m.Children {
	const ids = answeredIds(proposalOf(tableId), game);
	if (!ids) return m('p.needs-proposal__unchecked', t('needs.stage.not_checked'));

	return [
		m(
			'p.needs-proposal__count',
			t('needs.ours.answers', { n: ids.length, total: game.needs.length }),
		),
		m(NeedsAnswered, { needs: game.needs, answered: ids }),
	];
}

function row(game: ClassNeedsGame, { tableId, nameIndex }: GameGroup): m.Vnode {
	const members = memberNames(tableId);

	return m('li', { key: tableId }, [
		m('details.needs-proposal', { 'data-testid': 'group-proposal' }, [
			m('summary.needs-proposal__summary', [
				m('strong', groupName(nameIndex)),
				members ? m('span.needs-members', { dir: 'auto' }, members) : null,
			]),
			m('p.needs-proposal__text', { dir: 'auto' }, sentText(proposalOf(tableId))),
			answers(game, tableId),
		]),
	]);
}

interface AllProposalsState {
	open: boolean;
}

export const AllProposals: m.Component<{ game: ClassNeedsGame }, AllProposalsState> = {
	oninit({ state }) {
		state.open = false;
	},
	view({ attrs: { game }, state }) {
		const groups = shownGroups(game);
		if (groups.length === 0) return null;
		const close = (): void => void (state.open = false);

		return m('.needs-proposals', [
			m(
				'button.needs-button',
				{ type: 'button', 'data-testid': 'all-proposals', onclick: () => (state.open = true) },
				t('needs.stage.all_proposals', { n: groups.length }),
			),
			m(
				Sheet,
				{ open: state.open, titleId: TITLE_ID, testId: 'all-proposals-sheet', onClose: close },
				[
					sheetTitle(TITLE_ID, t('needs.texts.proposals')),
					m(
						'ul.needs-proposals__list',
						groups.map((group) => row(game, group)),
					),
					sheetClose(close),
				],
			),
		]);
	},
};
