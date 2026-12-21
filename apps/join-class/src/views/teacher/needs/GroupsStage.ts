import m from 'mithril';
import { NEEDS_PART, NEEDS_STEP_KEY } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';
import '@/styles/needs/groups.scss';
import { everyChange } from '@/components/needs/tick';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents, unplacedStudents } from '@/lib/classroom/consoleHelpers';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { digitsOf } from '@/lib/needs/clockView';
import { needsStore } from '@/lib/needs/gameListeners';
import { partAt, stepAt } from '@/lib/needs/gameState';
import { groupName, membersOf } from '@/lib/needs/groups';
import { roundView } from '@/lib/needs/speakerView';
import type { StageAttrs } from './stages';

/**
 * Steps 4, 5 and 7 on the stage: every group with its name, its table and its people. Names
 * only, never who stands where. While the groups talk, each card shows whose minute it is.
 */

const MS_PER_SECOND = 1000;

const inRound = (game: ClassNeedsGame): boolean => partAt(game)?.key === NEEDS_PART.round;

const speakerOf = (game: ClassNeedsGame, table: ClassTable): string | null =>
	inRound(game) && table.memberUids.length > 1
		? roundView(game, table, serverNow()).speakerUid
		: null;

function readSpeakers(): string {
	const { game } = needsStore;

	return game ? classState.tables.map((table) => speakerOf(game, table) ?? '').join() : '';
}

function groupCard(
	game: ClassNeedsGame,
	table: ClassTable,
	onGroup: StageAttrs['onGroup'],
): m.Vnode {
	const speaker = speakerOf(game, table);

	return m(
		'li',
		{ key: table.tableId },
		m(
			'button.needs-groups__card',
			{ type: 'button', 'data-testid': 'needs-group-card', onclick: () => onGroup(table.n) },
			[
				m('span.needs-groups__title', [
					m('span.needs-groups__name', groupName(table.nameIndex ?? 0)),
					m('span.needs-groups__table', t('table.number', { n: table.n })),
				]),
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
			],
		),
	);
}

/** Two lines at most: what the class is asked, and how the step goes. */
function heading({ game }: StageAttrs): m.Children {
	const key = stepAt(game)?.key;
	if (key === NEEDS_STEP_KEY.tables) return m('p.needs-line', t('needs.stage.groups_note'));
	const question = key === NEEDS_STEP_KEY.needs ? 'talk_question' : 'ideas_question';
	const { speakSeconds } = game.plan.rules;
	const share = Math.min(
		speakSeconds,
		Math.floor(game.clock.plannedMs / MS_PER_SECOND / game.plan.rules.tableSize),
	);

	return m('.needs-groups-heading', [
		m('p.needs-question', t(`needs.stage.${question}`)),
		inRound(game) ? m('p.needs-line', t('needs.stage.speaking', { time: digitsOf(share) })) : null,
	]);
}

function unseated(): m.Children {
	if (!classState.rosterLoaded) return null;
	const names = unplacedStudents(rosterStudents(classState.roster), classState.tables).map(
		({ name }) => name,
	);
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
		if (tables.length === 0) {
			return m('p.needs-big', { role: 'status' }, t('needs.group.dealing'));
		}

		return [
			heading(attrs),
			m(
				'ul.needs-groups',
				{ 'data-testid': 'needs-groups' },
				tables.map((table) => groupCard(game, table, onGroup)),
			),
			unseated(),
		];
	},
};
