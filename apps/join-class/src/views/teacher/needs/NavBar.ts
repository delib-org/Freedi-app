import m from 'mithril';
import { opensGroups } from '@freedi/shared-types';
import type { ClassNeedsGame, LessonStatus } from '@freedi/shared-types';
import { UpdateLine } from '@/components/UpdateLine';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { hasFailedWork, stepAt, stepNameKey } from '@/lib/needs/gameState';
import { revealOf } from '@/lib/needs/podiumReveal';
import { primaryOf, skipToResultsOf } from '@/lib/needs/teacherMoves';
import { changeLessonStatus } from '../consoleActions';
import { gamesBack } from '../consoleBack';
import { iconLabel } from '../ConsoleIcon';
import { ClockControls } from './ClockControls';
import { MoreMenu, askToEnd } from './MoreMenu';
import { ReturnRows } from './returnRows';
import { StepPeek, circleId, openPeek, togglePeek } from './StepPeek';
import {
	goToStep,
	isChangingGroups,
	isMoving,
	moveRefusal,
	moveRefusalReason,
	pressPrimary,
	revealPlace,
} from './gameActions';
import { statusText } from './statusLine';
import type { ClassCounts } from './statusLine';

/**
 * The teacher's bar under the stage, in one order at every step: the nine circles, one status
 * line, the clock and its buttons, one step back, and the one thing to press next.
 */

export interface NavBarAttrs {
	game: ClassNeedsGame;
	status: LessonStatus;
	counts: ClassCounts | null;
	/** The step whose card is open, or null. */
	peeked: number | null;
	/** The lesson's language, if the teacher set one. */
	language: string | undefined;
	onShowQr: () => void;
}

function circle({ game, peeked }: NavBarAttrs, index: number): m.Vnode {
	const state = index === game.stepIndex ? 'current' : index < game.stepIndex ? 'done' : 'upcoming';
	const open = peeked === index;

	return m(
		'li',
		m(
			'button.needs-steps__circle',
			{
				id: circleId(index),
				type: 'button',
				class: `needs-steps__circle--${state}`,
				'aria-label': `${index + 1}. ${t(stepNameKey(game.plan.steps[index].key))}`,
				'aria-current': state === 'current' ? 'step' : undefined,
				'aria-expanded': String(open),
				'data-testid': circleId(index),
				onclick: () => togglePeek(index),
			},
			String(index + 1),
		),
	);
}

function statusLine({ game, status, counts }: NavBarAttrs): m.Children {
	if (status === 'paused')
		return m('p.needs-bar__status', { role: 'status' }, t('lesson.paused.title'));
	const refused = moveRefusal(game);
	const alarming = refused !== null || hasFailedWork(game);

	return m(
		'p.needs-bar__status',
		{
			class: alarming ? 'needs-bar__status--alert' : '',
			role: alarming ? 'alert' : undefined,
			'data-testid': 'needs-status',
		},
		refused ?? statusText(game, counts),
	);
}

function primaryButton(label: string, onclick: () => void, waits = false): m.Vnode {
	return m(
		'button.needs-button.needs-button--primary.needs-bar__primary',
		{ type: 'button', 'data-testid': 'needs-primary', disabled: waits || isMoving(), onclick },
		label,
	);
}

function primary({ game, status }: NavBarAttrs): m.Vnode {
	if (status === 'paused') {
		return primaryButton(t('console.resume'), () => void changeLessonStatus(game.mainId, 'resume'));
	}
	const skipTo = skipToResultsOf(game, moveRefusalReason(game));
	if (skipTo !== null) {
		return primaryButton(t('needs.bar.to_results'), () => void goToStep(game, skipTo));
	}
	const { rolling, next: place } = revealOf(game, serverNow());
	const opens = rolling ?? place;
	if (opens) {
		const wait = rolling !== null || isChangingGroups();

		// Not `disabled` while the drums roll: the focus stays for the next press.
		return m(
			'button.needs-button.needs-button--primary.needs-bar__primary',
			{
				type: 'button',
				'data-testid': 'needs-primary',
				'aria-disabled': wait ? 'true' : undefined,
				onclick: wait ? undefined : () => void revealPlace(game.mainId, opens.place),
			},
			t('needs.bar.reveal', { n: opens.place }),
		);
	}
	const { move, labelKey, waits } = primaryOf(game);
	const next = game.plan.steps[game.stepIndex + 1];
	const label = t(labelKey, { name: next ? t(stepNameKey(next.key)) : '' });

	const go = (): void => {
		if (move === 'end') askToEnd(game.mainId);
		else void pressPrimary(game, move);
	};

	return primaryButton(label, go, waits);
}

function wayBack(): m.Children {
	const back = gamesBack();

	return m(
		m.route.Link,
		{
			href: back.href,
			class: 'needs-button needs-button--primary needs-bar__primary',
			'data-testid': 'needs-primary',
		},
		t('teacher.back.to', { name: back.label }),
	);
}

/** What the class does now: the clock, one step back, and the one thing to press next. */
function controls(attrs: NavBarAttrs): m.Children {
	const { game, status } = attrs;

	return [
		status === 'paused' ? null : m(ClockControls, { game }),
		game.stepIndex > 0 && status !== 'paused'
			? m(
					'button.needs-button',
					{
						type: 'button',
						'data-opens-peek': '',
						'data-testid': 'needs-back',
						onclick: () => openPeek(game.stepIndex - 1),
					},
					iconLabel('reset', t('needs.bar.back')),
				)
			: null,
		primary(attrs),
	];
}

export const NavBar: m.Component<NavBarAttrs> = {
	view({ attrs }) {
		const { game, status, peeked, language, onShowQr } = attrs;
		const ended = status === 'ended';
		const held = ended || status === 'paused';

		return m('nav.needs-bar', { 'aria-label': t('needs.bar.label'), 'data-testid': 'needs-bar' }, [
			// Keyed in a list of its own: another circle is another card, which takes the focus.
			peeked === null ? null : [m(StepPeek, { key: `peek-${peeked}`, game, index: peeked, held })],
			status === 'ended' ? null : m(ReturnRows, { mainId: game.mainId }),
			m('.needs-bar__group.needs-bar__group--where', [
				m(
					'ol.needs-steps',
					{ 'aria-label': t('needs.bar.steps') },
					game.plan.steps.map((_, index) => circle(attrs, index)),
				),
				ended
					? m('p.needs-bar__status', { role: 'status' }, t('console.ended_banner'))
					: statusLine(attrs),
				m(MoreMenu, {
					mainId: game.mainId,
					status,
					language,
					onShowQr,
					// Where students open the groups she may hand over to the computer before any is open.
					canSeatAgain:
						!held &&
						stepAt(game)?.type === 'seating' &&
						(game.groups.length > 0 || opensGroups(game.plan)),
					canMixAgain: !held && stepAt(game)?.type === 'needsPick' && game.needs.length > 0,
				}),
			]),
			m(UpdateLine, { bar: true }),
			m('.needs-bar__group.needs-bar__group--do', ended ? wayBack() : controls(attrs)),
		]);
	},
};
