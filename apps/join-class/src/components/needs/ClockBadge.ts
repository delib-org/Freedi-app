import m from 'mithril';
import type { GameClock } from '@freedi/shared-types';
import '@/styles/needs/clock.scss';
import { t } from '@/lib/i18n';
import { serverNow } from '@/lib/classroom/serverClock';
import { clockView } from '@/lib/needs/clockView';
import type { ClockMode } from '@/lib/needs/clockView';
import { everyClockChange } from './tick';

/** The step clock, the same on a phone, on the stage and in the teacher's bar. Nothing in an untimed part. */

const LABEL_KEY: Record<Exclude<ClockMode, 'none'>, string> = {
	left: 'needs.clock.left',
	ending: 'needs.clock.ending',
	stopped: 'needs.clock.stopped',
	over: 'needs.clock.over',
};

/** Said aloud when it changes; the running digits are not, or a screen reader would never stop. */
const ANNOUNCED: ReadonlySet<ClockMode> = new Set(['ending', 'stopped', 'over']);

export interface ClockBadgeAttrs {
	clock: GameClock;
	/** Draw the bar of time left under the words (phones). */
	bar?: boolean;
	/** The clock that speaks. One per screen. */
	announce?: boolean;
}

interface ClockBadgeState {
	clock: GameClock;
	stop?: () => void;
}

export const ClockBadge: m.Component<ClockBadgeAttrs, ClockBadgeState> = {
	oninit(vnode) {
		vnode.state.clock = vnode.attrs.clock;
	},
	oncreate(vnode) {
		vnode.state.stop = everyClockChange(() => vnode.state.clock, m.redraw);
	},
	onbeforeupdate(vnode) {
		vnode.state.clock = vnode.attrs.clock;

		return true;
	},
	onremove(vnode) {
		vnode.state.stop?.();
	},
	view({ attrs }) {
		const { mode, digits, share } = clockView(attrs.clock, serverNow());
		if (mode === 'none') return null;

		return m('.needs-clock', { class: `needs-clock--${mode}`, 'data-testid': 'needs-clock' }, [
			m('.needs-clock__line', { role: 'timer', 'aria-live': 'off' }, [
				m('span.needs-clock__label', t(LABEL_KEY[mode])),
				mode === 'over' ? null : m('bdi.needs-clock__digits', { dir: 'ltr' }, digits),
			]),
			attrs.bar
				? m(
						'.needs-clock__bar',
						{ 'aria-hidden': 'true' },
						m('span.needs-clock__fill', { style: { '--share': String(share) } }),
					)
				: null,
			attrs.announce
				? m(
						'span.needs-clock__spoken',
						{ role: 'status' },
						ANNOUNCED.has(mode) ? t(LABEL_KEY[mode]) : '',
					)
				: null,
		]);
	},
};
