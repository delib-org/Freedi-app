import m from 'mithril';
import type { ClassNeedsGame } from '@freedi/shared-types';
import '@/styles/student-frame.scss';
import '@/styles/needs/student.scss';
import { Challenge } from '@/components/needs/Challenge';
import { ClockBadge } from '@/components/needs/ClockBadge';
import { LanguageButton } from '@/components/LanguageButton';
import { stepProgress } from '@/components/StudentFrame';
import { UpdateLine } from '@/components/UpdateLine';
import { classState } from '@/lib/classroom/classState';
import { t } from '@/lib/i18n';
import { awayNotice, closeAwayNotice } from '@/lib/needs/awayMark';
import { SLOW_AFTER_MS, needsStore } from '@/lib/needs/gameListeners';
import { groupName, groupOf, showsGroupNumber } from '@/lib/needs/groups';
import { groupPress } from '@/lib/needs/groupPress';
import { challengeOf, progressOf, stepAt, stepNameKey } from '@/lib/needs/gameState';
import { hasInfo, isInfoOpen, openInfo } from '@/lib/needs/infoLayer';
import { getCustomDisplayName, getMainStatement } from '@/lib/store';
import { InfoLayer } from './InfoLayer';
import { MyName } from './myName';

/**
 * The phone frame of a needs game: step name and "step n of 9" in small, the question the class
 * solves as the title, the clock and the student's badge. It draws from the last known game doc, so it never waits for the network, and it
 * says so when the network is slow or gone. The clock runs in every state.
 */

export interface NeedsFrameAttrs {
	game: ClassNeedsGame | null;
	instruction?: string;
	/** What the student does here: a button, or a line that says it is done. */
	action?: m.Children;
}

function networkKey(): string | null {
	if (navigator.onLine === false) return 'needs.net.offline';
	const waited = Date.now() - needsStore.waitingSince;

	return !needsStore.live && waited >= SLOW_AFTER_MS ? 'needs.net.slow' : null;
}

function networkLine(): m.Children {
	const key = networkKey();

	return key ? m('p.needs-net', { role: 'status', 'data-testid': 'needs-net' }, t(key)) : null;
}

function awayLine(): m.Children {
	return awayNotice.shown
		? m('p.needs-net', { role: 'status', 'data-testid': 'away-notice' }, [
				t('needs.away.back'),
				' ',
				m('button.needs-pill', { type: 'button', onclick: closeAwayNotice }, t('needs.away.ok')),
			])
		: null;
}

function myName(): string | null {
	return classState.mySubscription?.user?.displayName?.trim() || getCustomDisplayName();
}

/** Who the student is, and once seated their group and where it sits. */
function badge(game: ClassNeedsGame | null): m.Children {
	const name = myName();
	const group = groupOf(game, classState.mySubscription?.tableId);
	if (!name && !group) return null;

	const place =
		game && group && showsGroupNumber(game) ? ` · ${t('table.number', { n: group.n })}` : '';

	return m('.needs-badge', { 'data-testid': 'needs-badge' }, [
		name ? m(MyName, { game, name }) : null,
		group ? m('span.needs-badge__group', `${groupName(group.nameIndex)}${place}`) : null,
	]);
}

/** Opens what the class works on, over the work. */
function infoButton(game: ClassNeedsGame): m.Vnode {
	return m(
		'button.needs-info-open',
		{
			type: 'button',
			'aria-haspopup': 'dialog',
			'data-testid': 'needs-info-open',
			onclick: () => openInfo(game),
		},
		t('needs.info.open'),
	);
}

/** What this phone last read out, so a drawing that changes nothing is silent. */
let announced = '';

/**
 * The class moved this phone to other work: the reader and the keyboard go to what it says now.
 * A student who is in the middle of something here keeps their place.
 */
function announce({ attrs, dom }: m.VnodeDOM<NeedsFrameAttrs>): void {
	const { game, instruction = '' } = attrs;
	const key = game ? `${game.mainId}|${stepAt(game)?.key}|${instruction}` : '';
	if (!key || key === announced) return;
	const isFirst = announced === '';
	announced = key;
	const isFree = document.activeElement === document.body;
	if (isFirst || !isFree) return;
	const heading = instruction ? '.frame__instruction' : '.frame__stage';
	dom.querySelector<HTMLElement>(heading)?.focus({ preventScroll: true });
}

export const NeedsFrame: m.Component<NeedsFrameAttrs> = {
	oncreate: announce,
	onupdate: announce,

	view({ attrs, children }) {
		const { game, instruction, action } = attrs;
		const step = game ? stepAt(game) : null;
		const challenge = game ? challengeOf(game) : null;

		return m('section.frame.needs-frame', [
			m('header.frame__header.frame__header--with-language', [
				m('h2.frame__stage', { tabindex: -1 }, t(step ? stepNameKey(step.key) : 'needs.kind_name')),
				game ? stepProgress(progressOf(game)) : null,
				m('.frame__language', m(LanguageButton)),
			]),
			challenge ? m(Challenge, { text: challenge }) : null,
			m('.needs-frame__status', [
				game ? m(ClockBadge, { clock: game.clock, bar: true, announce: true }) : null,
				game && hasInfo(game) ? infoButton(game) : null,
				badge(game),
			]),
			networkLine(),
			awayLine(),
			m(UpdateLine),
			m('main.frame__content', [
				instruction ? m('h1.frame__instruction', { tabindex: -1, dir: 'auto' }, instruction) : null,
				children,
			]),
			// What the server answered to a press about groups, above the buttons.
			groupPress.notice
				? m('p.needs-net', { role: 'alert', 'data-testid': 'needs-notice' }, t(groupPress.notice))
				: null,
			action ? m('footer.frame__action', action) : null,
			game && isInfoOpen(game) ? m(InfoLayer, { game, main: getMainStatement() }) : null,
		]);
	},
};
