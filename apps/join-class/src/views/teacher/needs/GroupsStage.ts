import m from 'mithril';
import {
	NEEDS_PART,
	NEEDS_STEP_KEY,
	groupGameOf,
	groupPaceOf,
	guidingRoundOf,
} from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';
import '@/styles/needs/groups.scss';
import { everyChange } from '@/components/needs/tick';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents, unplacedStudents } from '@/lib/classroom/consoleHelpers';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { needsStore } from '@/lib/needs/gameListeners';
import { partAt, stepAt } from '@/lib/needs/gameState';
import { byPriority } from '@/lib/needs/priority';
import { groupName, membersOf, showsGroupNumber } from '@/lib/needs/groups';
import { roundView } from '@/lib/needs/speakerView';
import { questionLine } from './groupQuestion';
import { isOpeningGroups, noGroupYet, openGroupsHeading } from './openGroupsStage';
import type { StageAttrs } from './stages';

/**
 * Steps 4, 5 and 7 and the investigation questions on the stage: every group with its name, its table and its people. Names
 * only, never who stands where. While the groups talk, each card shows whose minute it is.
 */

const inRound = (game: ClassNeedsGame): boolean => partAt(game)?.key === NEEDS_PART.round;

/**
 * Nobody while the next student prepares: the marked name is the one who speaks now. In an
 * 'ownPace' game, only a student who pressed.
 */
function speakerOf(game: ClassNeedsGame, table: ClassTable): string | null {
	if (game.plan.rules.ownPace) return groupPaceOf(game, table, serverNow()).speakerUid;
	if (!inRound(game) || table.memberUids.length <= 1) return null;
	const { speakerUid, preparing } = roundView(game, table, serverNow());

	return preparing ? null : speakerUid;
}

function readSpeakers(): string {
	const { game } = needsStore;

	if (!game) return '';

	// A group's part is read too: a turn that runs out moves it on with no write.
	return classState.tables
		.map((table) => {
			const part = groupGameOf(game, table, serverNow()).partIndex;

			return `${part}${speakerOf(game, table) ?? ''}`;
		})
		.join();
}

function groupCard(
	game: ClassNeedsGame,
	table: ClassTable,
	onGroup: StageAttrs['onGroup'],
): m.Vnode {
	const speaker = speakerOf(game, table);
	const question = questionLine(groupGameOf(game, table, serverNow()), table);

	return m(
		'li',
		{ key: table.tableId },
		m(
			'button.needs-groups__card',
			{ type: 'button', 'data-testid': 'needs-group-card', onclick: () => onGroup(table.n) },
			[
				m('span.needs-groups__title', [
					m('span.needs-groups__name', groupName(table.nameIndex ?? 0)),
					showsGroupNumber(game)
						? m('span.needs-groups__table', t('table.number', { n: table.n }))
						: null,
				]),
				isOpeningGroups(game)
					? m(
							'span.needs-groups__count',
							t('needs.group.count', {
								n: table.memberUids.length,
								max: game.plan.rules.tableSize,
							}),
						)
					: null,
				m(
					'span.needs-groups__members',
					membersOf(table, classState.roster).map(({ uid, name }) =>
						m(
							'span.needs-groups__member',
							{ class: uid === speaker ? 'needs-groups__member--speaks' : '', dir: 'auto' },
							name,
						),
					),
				),
				question ? m('span.needs-groups__question', { dir: 'auto' }, question) : null,
			],
		),
	);
}

/** While the groups look for a solution: what it should answer, the most important first. */
function priorities(game: ClassNeedsGame): m.Children {
	if (stepAt(game)?.key !== NEEDS_STEP_KEY.groupProposal || game.needs.length === 0) return null;

	return m('section.needs-wanted', { 'data-testid': 'stage-priorities' }, [
		m('h2.needs-wanted__title', t('needs.priority.title')),
		m(
			'ol.needs-wanted__rows',
			byPriority(game.needs).map(({ needId, text }, i) =>
				m('li.needs-wanted__row', { key: needId }, [
					m('span.needs-board__number', { 'aria-hidden': 'true' }, String(i + 1)),
					m('span', { dir: 'auto' }, text),
				]),
			),
		),
	]);
}

/** At their own pace the students take turns by a press, so no name is marked on the stage. */
const turnsLine = ({ plan }: ClassNeedsGame): string =>
	t(plan.rules.ownPace ? 'needs.stage.own_turns' : 'needs.stage.speaking');

function guidingHeading(game: ClassNeedsGame): m.Children {
	const now = guidingRoundOf(game);
	if (!now) return null;
	const round = now.max > 1 ? t('needs.questions.round', { n: now.round + 1, max: now.max }) : null;
	const line = now.choosing ? round : turnsLine(game);

	return m('.needs-groups-heading', [
		m(
			'p.needs-question',
			t(now.choosing ? 'needs.stage.choose_question' : 'needs.stage.group_questions'),
		),
		line ? m('p.needs-line', line) : null,
	]);
}

/** Two lines at most: what the class is asked, and how the step goes. */
function heading({ game }: StageAttrs): m.Children {
	const key = stepAt(game)?.key;
	if (key === NEEDS_STEP_KEY.tables) return m('p.needs-line', t('needs.stage.groups_note'));
	if (key === NEEDS_STEP_KEY.guiding) return guidingHeading(game);
	const question = key === NEEDS_STEP_KEY.needs ? 'talk' : 'ideas';

	return m('.needs-groups-heading', [
		m('p.needs-question', t(`needs.round.${question}`)),
		inRound(game) ? m('p.needs-line', turnsLine(game)) : null,
	]);
}

function unseated(game: ClassNeedsGame): m.Children {
	const isOpening = isOpeningGroups(game);
	if (!classState.rosterLoaded) return isOpening ? noGroupYet(null) : null;
	const names = unplacedStudents(rosterStudents(classState.roster), classState.tables).map(
		({ name }) => name,
	);
	if (isOpening) return noGroupYet(names.length);
	if (names.length === 0) return null;

	return m('p.needs-line.needs-groups__none', { 'data-testid': 'needs-unseated' }, [
		m('strong', `${t('needs.group.none')}: `),
		m('span', { dir: 'auto' }, names.join(', ')),
	]);
}

interface GroupsState {
	stop?: () => void;
}

export const GroupsStage: m.Component<StageAttrs, GroupsState> = {
	oncreate({ state }) {
		state.stop = everyChange(readSpeakers, m.redraw);
	},
	onremove({ state }) {
		state.stop?.();
	},
	view({ attrs }) {
		const { game, onGroup } = attrs;
		const tables = classState.tables.filter((table) => table.memberUids.length > 0);
		const isOpening = isOpeningGroups(game);
		if (tables.length === 0 && !isOpening) {
			return m('p.needs-big', { role: 'status' }, t('needs.group.dealing'));
		}

		return [
			isOpening ? openGroupsHeading(game) : heading(attrs),
			priorities(game),
			m(
				'ul.needs-groups',
				{ 'data-testid': 'needs-groups' },
				tables.map((table) => groupCard(game, table, onGroup)),
			),
			unseated(game),
		];
	},
};
