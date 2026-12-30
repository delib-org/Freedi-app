import m from 'mithril';
import { NEEDS_PART, NEEDS_STEP_KEY, guidingRoundOf } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';
import '@/styles/needs/round.scss';
import { everyChange } from '@/components/needs/tick';
import { classState } from '@/lib/classroom/classState';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { digitsOf } from '@/lib/needs/clockView';
import { partAt, stepAt } from '@/lib/needs/gameState';
import { myGroupGame } from '@/lib/needs/groupPace';
import { membersOf } from '@/lib/needs/groups';
import type { GroupMember } from '@/lib/needs/groups';
import { roundReading, roundView } from '@/lib/needs/speakerView';
import type { RoundView, Turn } from '@/lib/needs/speakerView';
import { getUserState } from '@/lib/user';
import { watchTableRoster } from '../../c2/rosterWatch';
import type { TableRosterWatch } from '../../c2/rosterWatch';
import { NeedsFrame } from '../NeedsFrame';
import { floorAction, floorBody, floorReading, floorState } from '../ownFloor';
import type { FloorState } from '../ownFloor';
import { CHOOSE_THEN_TALK, partMarker } from '../partMarker';
import { priorityList } from '../priorityList';
import { questionCard } from '../questionCard';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * The speaking round of steps 5 and 7 (S5a, S7a) and of the investigation questions: everyone in the group has the same time, one
 * after the other, with a few seconds between two turns for the next one to prepare. Nobody presses anything and nothing is written while the round runs.
 * In an 'ownPace' game a student takes the turn by a press instead (ownFloor.ts).
 */

interface RoundWords {
	/** Null where the group's question is the title. */
	title: string | null;
	prompt: string;
	solo: string;
}

const TALK: RoundWords = {
	title: 'needs.round.talk',
	prompt: 'needs.round.talk_prompt',
	solo: 'needs.round.solo',
};
const IDEAS: RoundWords = {
	title: 'needs.round.ideas',
	prompt: 'needs.round.ideas_prompt',
	solo: 'needs.round.solo',
};
const QUESTION: RoundWords = {
	title: null,
	prompt: 'needs.round.question_prompt',
	solo: 'needs.questions.solo',
};

function wordsOf(game: ClassNeedsGame): RoundWords {
	if (guidingRoundOf(game)) return QUESTION;

	return stepAt(game)?.key === NEEDS_STEP_KEY.groupProposal ? IDEAS : TALK;
}

const myUid = (): string | undefined => getUserState().user?.uid;

function readRound(floor: FloorState): string {
	const game = myGroupGame();
	const { table } = classState;
	if (!game || !table) return '';
	if (game.plan.rules.ownPace) return floorReading(floor, game, table, myUid());

	return roundReading(roundView(game, table, serverNow(), myUid()));
}

function turnText({ state, inSeconds }: Turn): string {
	return state === 'next'
		? t('needs.round.state.next', { time: digitsOf(inSeconds) })
		: t(`needs.round.state.${state}`);
}

function turnRow({ uid, name, isMe }: GroupMember, turn: Turn): m.Vnode {
	return m(
		'li.needs-turns__row',
		{ key: uid, class: `needs-turns__row--${turn.state}`, 'data-testid': 'needs-turn' },
		[
			m('span.needs-turns__name', [
				m('span', { dir: 'auto' }, name),
				isMe ? ` ${t('table.you')}` : null,
			]),
			m('span.needs-turns__state', turnText(turn)),
		],
	);
}

/** What this student does now, in one line. */
function myLine({ mode, turns }: RoundView, words: RoundWords): string {
	if (mode === 'mine') return t(words.prompt);
	const mine = turns.find(({ uid }) => uid === myUid());
	if (mode === 'open') return t('needs.round.open');
	if (mine?.state === 'next') {
		return t('needs.round.in', { time: digitsOf(mine.inSeconds) });
	}

	return t(mine?.state === 'after' ? 'needs.round.after' : 'needs.round.spoke');
}

function speakerCard(
	round: RoundView,
	members: readonly GroupMember[],
	words: RoundWords,
): m.Vnode {
	const speaker = members.find(({ uid }) => uid === round.speakerUid);
	const { preparing } = round;
	const name = speaker?.name ?? '';
	const headline = {
		mine: t(preparing ? 'needs.round.ready_mine' : 'turn.answer_mine'),
		other: t(preparing ? 'needs.round.ready_other' : 'proposals.talk.speaking', { name }),
		open: t('needs.round.all_spoke'),
		solo: '',
	}[round.mode];

	return m(
		'section.needs-speaker',
		{
			// The card turns gold when the time to speak starts, not before.
			class: `needs-speaker--${preparing ? 'ready' : round.mode}`,
			'data-testid': 'needs-speaker',
		},
		[
			// Said aloud when the speaker changes; the digits are not.
			m('p.needs-speaker__who', { role: 'status', dir: 'auto' }, headline),
			round.speakerUid === null
				? null
				: [
						m('bdi.needs-speaker__digits', { dir: 'ltr', role: 'timer' }, digitsOf(round.seconds)),
						m(
							'.needs-speaker__bar',
							{ 'aria-hidden': 'true' },
							m('span', { style: { '--share': String(round.share) } }),
						),
					],
			m('p.needs-speaker__line', myLine(round, words)),
		],
	);
}

function roundOf(
	game: ClassNeedsGame,
	table: ClassTable,
	roster: TableRosterWatch,
	words: RoundWords,
): m.Children {
	const round = roundView(game, table, serverNow(), myUid());
	if (round.mode === 'solo') {
		return m('.needs-card', m('p.needs-card__title', t(words.solo)));
	}
	const members = membersOf(table, roster.subs, myUid());

	return [
		speakerCard(round, members, words),
		m('section.needs-turns', [
			m('p.needs-turns__title', t('needs.round.each', { time: digitsOf(round.eachSeconds) })),
			m(
				'ul.needs-turns__list',
				members.map((member, i) => turnRow(member, round.turns[i])),
			),
		]),
	];
}

interface RoundState {
	roster: TableRosterWatch;
	floor: FloorState;
	stop?: () => void;
}

export const Round: m.Component<NeedsStepAttrs, RoundState> = {
	oninit({ attrs, state }) {
		state.roster = watchTableRoster(attrs.main.statementId);
		state.floor = floorState();
	},
	oncreate({ state }) {
		state.stop = everyChange(() => readRound(state.floor), m.redraw);
	},
	onremove({ state }) {
		state.roster.stop();
		state.stop?.();
	},
	view({ attrs: { game }, state }) {
		state.roster.sync(classState.mySubscription?.tableId);
		const words = wordsOf(game);
		const part = partAt(game)?.key;
		const { table } = classState;
		const talking = part === NEEDS_PART.round;
		// The group looks for a solution: what it should answer, the most important first.
		const solving = talking && words === IDEAS && game.needs.length > 0;

		const title = talking && words.title ? t(words.title) : undefined;

		const floor =
			game.plan.rules.ownPace && talking && table
				? { state: state.floor, game, table, myUid: myUid() }
				: null;

		return m(
			NeedsFrame,
			{ game, instruction: title, action: floor ? floorAction(floor) : undefined },
			[
				partMarker(part, words === QUESTION ? CHOOSE_THEN_TALK : undefined),
				words === QUESTION && table ? questionCard(game, table) : null,
				floor
					? floorBody(floor, membersOf(floor.table, state.roster.subs, myUid()), words)
					: talking && table
						? roundOf(game, table, state.roster, words)
						: m(
								'.needs-card',
								m('p.needs-card__title', t(talking ? 'needs.loading' : 'needs.look_up')),
							),
				solving ? m('section.needs-priority-card', priorityList({ needs: game.needs })) : null,
			],
		);
	},
};
