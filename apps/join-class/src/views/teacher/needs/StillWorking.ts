import m from 'mithril';
import '@/styles/needs/class-needs.scss';
import { t } from '@/lib/i18n';

/**
 * Who the class still waits for, the same on every step where students work: a few names and
 * "+N", the rest on a tap. It is on the big screen, so it says only that they still work.
 */

export interface Waited {
	key: string;
	/** A student's or a group's name. */
	name: string;
	/** Said beside the name: who sits in the group, or that the phone is not ready. */
	detail?: string;
}

/** Names shown before the list is opened; one more than this is shown too, rather than "+1". */
export const WAITED_SHOWN = 8;

export interface StillWorkingAttrs {
	waited: Waited[];
	/** The line when nobody is waited for. */
	doneKey: string;
	/** Said on the same line, before the names: on a full stage every line counts. */
	lead?: m.Children;
}

interface StillWorkingState {
	open: boolean;
}

function item({ key, name, detail }: Waited): m.Vnode {
	return m('li', { key }, [
		m('bdi', name),
		detail ? m('span.needs-waited__detail', [' (', m('bdi', detail), ')']) : null,
	]);
}

export const StillWorking: m.Component<StillWorkingAttrs, StillWorkingState> = {
	oninit({ state }) {
		state.open = false;
	},
	view({ attrs: { waited, doneKey, lead }, state }) {
		if (waited.length === 0) {
			return [
				lead ? m('p.needs-line', lead) : null,
				m('p.needs-line', { role: 'status' }, t(doneKey)),
			];
		}
		const long = waited.length > WAITED_SHOWN + 1;
		const shown = long && !state.open ? waited.slice(0, WAITED_SHOWN) : waited;

		const attrs = {
			'data-testid': 'needs-not-yet',
			class: long && state.open ? 'needs-waited__row--open' : '',
		};

		return m('.needs-waited__row', attrs, [
			lead ? m('span.needs-waited__title', [lead, ' · ']) : null,
			m('span.needs-waited__title', `${t('needs.waited.title')}:`),
			m('ul.needs-waited__names', shown.map(item)),
			long
				? m(
						'button.needs-button',
						{
							type: 'button',
							'data-testid': 'waited-more',
							'aria-expanded': String(state.open),
							'aria-label': state.open
								? t('needs.waited.less')
								: t('needs.waited.more', { n: waited.length - shown.length }),
							onclick: () => (state.open = !state.open),
						},
						state.open
							? t('needs.waited.less')
							: m('bdi', { dir: 'ltr' }, `+${waited.length - shown.length}`),
					)
				: null,
		]);
	},
};
