import m from 'mithril';
import '@/styles/needs/challenge.scss';

/**
 * The question the class solves, as the title of a phone at every step. Two lines at rest; a
 * longer one is a button that opens the whole text. Whether it is cut is measured, not guessed.
 */

export interface ChallengeAttrs {
	text: string;
}

interface ChallengeState {
	text: string;
	open: boolean;
	cut: boolean;
}

function measure({ dom, state }: m.VnodeDOM<ChallengeAttrs, ChallengeState>): void {
	if (state.open) return;
	const words = dom.querySelector('.needs-challenge__text');
	const cut = words !== null && words.scrollHeight > words.clientHeight + 1;
	if (cut === state.cut) return;
	state.cut = cut;
	m.redraw();
}

export const Challenge: m.Component<ChallengeAttrs, ChallengeState> = {
	oninit({ attrs, state }) {
		Object.assign(state, { text: attrs.text, open: false, cut: false });
	},
	oncreate: measure,
	onupdate: measure,
	view({ attrs: { text }, state }) {
		if (text !== state.text) Object.assign(state, { text, open: false });
		const words = m('span.needs-challenge__text', { dir: 'auto' }, text);

		return m(
			'h1.needs-challenge',
			{ class: state.open ? 'needs-challenge--open' : '', 'data-testid': 'needs-challenge' },
			state.cut
				? m(
						'button.needs-challenge__toggle',
						{
							type: 'button',
							'aria-expanded': String(state.open),
							onclick: () => (state.open = !state.open),
						},
						[
							words,
							m(
								'svg.needs-challenge__arrow',
								{ viewBox: '0 0 20 20', 'aria-hidden': 'true' },
								m('path', { d: 'M4 7l6 6 6-6' }),
							),
						],
					)
				: words,
		);
	},
};
