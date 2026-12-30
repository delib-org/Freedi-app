import m from 'mithril';
import {
	FLOOR,
	NEEDS_REFUSAL,
	WHO_STARTS_MS,
	effectiveNow,
	groupPaceOf,
	turnMsOf,
} from '@freedi/shared-types';
import type { ClassNeedsGame, ClassTable, GroupPace } from '@freedi/shared-types';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { classNeedsStudent } from '@/lib/needs/api';
import { digitsOf } from '@/lib/needs/clockView';
import type { GroupMember } from '@/lib/needs/groups';
import { captureException } from '@/lib/sentry';

/**
 * The round of an 'ownPace' game: nobody is given a turn. A student takes it by a press, and the
 * same button then says they have finished. The group's one stored fact is `table.pace`; the rest
 * is derived from it and the clock, so a turn that runs out needs no write.
 */

/** The second tap of a double tap on "I want to speak" must not end the turn it started. */
export const FINISH_GUARD_MS = 1_000;
const MS_PER_SECOND = 1_000;

export interface FloorWords {
	prompt: string;
	solo: string;
}

export interface FloorState {
	/** A press that waits for its answer. */
	busy: boolean;
	failed: boolean;
	/** Since when this phone sees the floor free (server ms). */
	freeSince: number | null;
	/** Since when this phone sees my own turn (its own time: the class's clock may stand). */
	mineSince: number | null;
}

export const floorState = (): FloorState => ({
	busy: false,
	failed: false,
	freeSince: null,
	mineSince: null,
});

interface FloorNow {
	pace: GroupPace;
	/** Whole seconds the speaker still has. */
	seconds: number;
	/** Share of the turn that is left, 0..1. */
	share: number;
	/** What each member gets, in whole seconds. */
	eachSeconds: number;
	isMine: boolean;
	/** This student had their turn or gave it up. */
	spoke: boolean;
	/** My own turn has only just started. */
	guarded: boolean;
}

/** My turn has only just appeared on this screen. */
function isGuarded(state: FloorState, isMine: boolean): boolean {
	if (!isMine) {
		state.mineSince = null;

		return false;
	}
	state.mineSince ??= Date.now();

	return Date.now() - state.mineSince < FINISH_GUARD_MS;
}

function floorNow({ state, game, table, myUid }: FloorInput): FloorNow {
	const now = serverNow();
	const pace = groupPaceOf(game, table, now);
	const turnMs = (pace.speakerUid && table.pace?.turnMs) || turnMsOf(game, table, pace.partIndex);
	const leftMs = pace.speakerUid ? pace.turnEndsMs - effectiveNow(game.clock, now) : 0;
	const isMine = pace.speakerUid !== null && pace.speakerUid === myUid;

	return {
		pace,
		seconds: Math.max(0, Math.ceil(leftMs / MS_PER_SECOND)),
		share: Math.min(1, Math.max(0, leftMs / turnMs)),
		eachSeconds: Math.floor(turnMs / MS_PER_SECOND),
		isMine,
		spoke: pace.spokenUids.includes(myUid ?? ''),
		guarded: isGuarded(state, isMine),
	};
}

/** Nobody has pressed for a while. */
function waitsForFirst(state: FloorState, { floor }: GroupPace): boolean {
	if (floor !== FLOOR.free) {
		state.freeSince = null;

		return false;
	}
	state.freeSince ??= serverNow();

	return serverNow() - state.freeSince >= WHO_STARTS_MS;
}

/** Changes exactly when the round would be drawn differently. */
export function floorReading(
	state: FloorState,
	game: ClassNeedsGame,
	table: ClassTable,
	myUid: string | undefined,
): string {
	const { pace, seconds, guarded } = floorNow({ state, game, table, myUid });
	const waiting = waitsForFirst(state, pace);

	return `${pace.partIndex}:${pace.floor}:${pace.speakerUid ?? ''}:${seconds}:${guarded}:${waiting}`;
}

interface FloorInput {
	state: FloorState;
	game: ClassNeedsGame;
	table: ClassTable;
	myUid: string | undefined;
}

function lineKey({ isMine, spoke, pace }: FloorNow, words: FloorWords, alone: boolean) {
	if (isMine) return words.prompt;
	if (pace.floor === FLOOR.open) return null;
	if (spoke) return 'needs.round.spoke';
	if (pace.floor === FLOOR.taken) return null;

	return alone ? words.solo : words.prompt;
}

function headlineOf(
	{ isMine, pace }: FloorNow,
	members: readonly GroupMember[],
	waiting: boolean,
): string {
	if (isMine) return t('turn.answer_mine');
	if (pace.floor === FLOOR.open) return t('needs.round.early');
	if (pace.floor === FLOOR.free) return waiting ? t('needs.round.who_starts') : '';
	const name = members.find(({ uid }) => uid === pace.speakerUid)?.name ?? '';

	return t('proposals.talk.speaking', { name });
}

function speakerCard(
	now: FloorNow,
	members: readonly GroupMember[],
	words: FloorWords,
	waiting: boolean,
): m.Vnode {
	const { pace, isMine } = now;
	const look = isMine ? 'mine' : pace.floor === FLOOR.open ? 'open' : 'other';
	const line = lineKey(now, words, members.length <= 1);

	return m(
		'section.needs-speaker',
		{ class: `needs-speaker--${look}`, 'data-testid': 'needs-speaker' },
		[
			// Said aloud when the speaker changes; the digits are not.
			m('p.needs-speaker__who', { role: 'status', dir: 'auto' }, headlineOf(now, members, waiting)),
			pace.speakerUid === null
				? null
				: [
						m('bdi.needs-speaker__digits', { dir: 'ltr', role: 'timer' }, digitsOf(now.seconds)),
						m(
							'.needs-speaker__bar',
							{ 'aria-hidden': 'true' },
							m('span', { style: { '--share': String(now.share) } }),
						),
					],
			line ? m('p.needs-speaker__line', t(line)) : null,
		],
	);
}

function memberRow({ uid, name, isMe }: GroupMember, { speakerUid, spokenUids }: GroupPace) {
	const turn = uid === speakerUid ? 'now' : spokenUids.includes(uid) ? 'done' : 'waits';

	return m(
		'li.needs-turns__row',
		{ key: uid, class: `needs-turns__row--${turn}`, 'data-testid': 'needs-turn' },
		[
			m('span.needs-turns__name', [
				m('span', { dir: 'auto' }, name),
				isMe ? ` ${t('table.you')}` : null,
			]),
			m('span.needs-turns__state', turn === 'waits' ? null : t(`needs.round.state.${turn}`)),
		],
	);
}

export function floorBody(
	input: FloorInput,
	members: readonly GroupMember[],
	words: FloorWords,
): m.Children {
	const now = floorNow(input);
	const waiting = waitsForFirst(input.state, now.pace);

	// Its class packs the screen tighter (round.scss): a small group is seen whole, no scrolling.
	return m('.needs-floor-body', [
		speakerCard(now, members, words, waiting),
		m('section.needs-turns', [
			m('p.needs-turns__title', t('needs.round.each', { time: digitsOf(now.eachSeconds) })),
			m(
				'ul.needs-turns__list',
				members.map((member) => memberRow(member, now.pace)),
			),
		]),
	]);
}

type FloorAction = 'takeFloor' | 'endTurn' | 'skipTurn';

async function press(input: FloorInput, action: FloorAction) {
	const { state, game, table } = input;
	const { pace, guarded } = floorNow(input);
	if (state.busy || (action !== 'takeFloor' && guarded)) return;
	state.busy = true;
	state.failed = false;
	try {
		const answer = await classNeedsStudent({
			action,
			mainId: game.mainId,
			tableId: table.tableId,
			partIndex: pace.partIndex,
		});
		// Someone was faster, or the game stands: the screen says so by itself.
		state.failed =
			!answer.ok &&
			answer.reason !== NEEDS_REFUSAL.floorTaken &&
			answer.reason !== NEEDS_REFUSAL.notLive;
	} catch (error) {
		captureException(error, { operation: 'needs.floorPress', mainId: game.mainId, action });
		state.failed = true;
	}
	state.busy = false;
	m.redraw();
}

/**
 * The button stays in one place: "I want to speak" becomes "I have finished". The place of the
 * small "I'll skip" is kept when it is not offered, so nothing moves under a finger.
 */
export function floorAction(input: FloorInput): m.Children {
	const { state } = input;
	const now = floorNow(input);
	const { pace, isMine, spoke, guarded } = now;
	// No turns now, or this student had theirs: the card says so, there is nothing to press.
	if (pace.floor === FLOOR.open || (spoke && !isMine)) return undefined;
	const main = m(
		'button.btn.btn--primary.needs-floor__main',
		{
			type: 'button',
			'data-testid': isMine ? 'floor-finish' : 'floor-take',
			'aria-busy': state.busy ? 'true' : undefined,
			disabled: state.busy || guarded || (!isMine && pace.floor !== FLOOR.free),
			onclick: () => void press(input, isMine ? 'endTurn' : 'takeFloor'),
		},
		t(isMine ? 'turn.finish' : 'needs.round.take'),
	);

	return m('.needs-floor', [
		main,
		m(
			'button.btn.btn--tertiary.needs-floor__skip',
			{
				type: 'button',
				class: isMine ? 'needs-floor__skip--away' : '',
				'data-testid': 'floor-skip',
				disabled: isMine || state.busy,
				onclick: () => void press(input, 'skipTurn'),
			},
			t('needs.round.skip'),
		),
		state.failed ? m('p.needs-floor__problem', { role: 'alert' }, t('turn.action_failed')) : null,
	]);
}
