import m from 'mithril';
import type { ClassNeedsGame, GameGroup } from '@freedi/shared-types';
import '@/styles/needs/class-needs.scss';
import '@/styles/needs/class-results.scss';
import { t } from '@/lib/i18n';
import { groupName } from '@/lib/needs/groups';
import { groupProposals, proposalOf } from '@/lib/needs/groupProposals';
import { byPriority } from '@/lib/needs/priority';
import { classCoverage, percent } from '@/lib/needs/proposalView';
import type { ClassCoverage } from '@/lib/needs/proposalView';
import { memberNames, membersLine } from './groupMembers';
import { StillWorking } from './StillWorking';
import type { StageAttrs } from './stages';

/**
 * The writing part of step 7 on the stage: how close the best proposal is to the class's goal,
 * and how many proposals answer each need, the most important need first. No proposal and no group is named beside a number.
 */

export const meter = (share: number, label?: string): m.Vnode =>
	m(
		'span.needs-meter',
		label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' },
		m('span', { style: { '--share': String(share) } }),
	);

export const sentCount = ({ groups, sent = {} }: ClassNeedsGame): number =>
	groups.filter(({ tableId }) => tableId in sent).length;

function goalPanel(game: ClassNeedsGame, { best }: ClassCoverage): m.Vnode {
	return m('.needs-goal', [
		m('p.needs-goal__label', t('needs.stage.best')),
		m('p.needs-goal__number', { 'data-testid': 'stage-best' }, [
			best === null ? '—' : m('bdi', `${percent(best)}%`),
		]),
		meter(best ?? 0),
		m('p.needs-goal__line', t('needs.stage.goal', { n: percent(game.plan.rules.goalShare) })),
		m(
			'p.needs-goal__line',
			{ role: 'status', 'data-testid': 'stage-sent' },
			t('needs.status.proposals', { k: sentCount(game), n: game.groups.length }),
		),
	]);
}

function needRows(game: ClassNeedsGame, { answeredBy }: ClassCoverage): m.Vnode {
	const total = Math.max(1, sentCount(game));

	return m('.needs-answered', [
		m('p.needs-goal__label', `${t('needs.priority.title')} · ${t('needs.stage.answered')}`),
		m(
			'ul.needs-answered__rows',
			byPriority(game.needs).map(({ needId, text }, i) =>
				m('li.needs-answered__row', { key: needId }, [
					m('span.needs-board__number', String(i + 1)),
					m('span.needs-answered__need', [
						m('span', { dir: 'auto' }, text),
						meter(Math.min(1, answeredBy[needId] / total)),
					]),
					m('strong.needs-answered__count', String(answeredBy[needId])),
				]),
			),
		),
	]);
}

/** Opens a group's sheet: a pen that was left, a proposal to hide. */
function groupButton(
	{ tableId, n, nameIndex }: GameGroup,
	game: ClassNeedsGame,
	onGroup: StageAttrs['onGroup'],
): m.Vnode {
	const sent = Boolean(game.sent?.[tableId]);
	const hidden = proposalOf(tableId)?.hiddenAt !== undefined;

	return m(
		'button.needs-button',
		{ key: tableId, type: 'button', 'data-testid': 'stage-group', onclick: () => onGroup(n) },
		[
			groupName(nameIndex),
			sent ? ` · ${t(hidden ? 'needs.stage.hidden' : 'needs.stage.group_sent')}` : null,
			membersLine({ tableId }),
		],
	);
}

/** The unit of this step is the group: who has not sent. */
function stillWriting({ groups, sent = {} }: ClassNeedsGame): m.Children {
	if (groups.length === 0) return null;
	const waited = groups
		.filter(({ tableId, size }) => size > 0 && !(tableId in sent))
		.map(({ tableId, nameIndex }) => ({
			key: tableId,
			name: groupName(nameIndex),
			detail: memberNames(tableId) || undefined,
		}));

	return m(StillWorking, { waited, doneKey: 'needs.stage.all_sent' });
}

export const ProposalStage: m.Component<StageAttrs> = {
	view({ attrs: { game, onGroup } }) {
		const coverage = classCoverage(groupProposals.all ?? [], game);

		return [
			m('p.needs-question.needs-question--small', t('needs.stage.one_proposal')),
			m('.needs-split', [goalPanel(game, coverage), needRows(game, coverage)]),
			stillWriting(game),
			m(
				'.needs-choices',
				game.groups.map((group) => groupButton(group, game, onGroup)),
			),
		];
	},
};
