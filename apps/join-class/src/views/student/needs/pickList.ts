import m from 'mithril';
import type { ClassNeed } from '@freedi/shared-types';
import '@/styles/needs/pick.scss';
import { t } from '@/lib/i18n';
import { picksFirst, raise, rankOf, toggleRank } from '@/lib/needs/pickRanking';

/**
 * The class's needs to pick from: a tap picks, and the picks rise to the top in their order.
 * Used at step 6 and by a student who comes late.
 */

export interface PickListAttrs {
	needs: readonly ClassNeed[];
	ranked: readonly string[];
	/** How many may be picked. */
	max: number;
	/** The need this student's own sentence joined. */
	mineId?: string | null;
	disabled?: boolean;
	onChange: (ranked: string[]) => void;
}

/** "n3" is need number 3 on every screen. */
export const needNumber = (needId: string): string => needId.slice(1);

function upButton({ ranked, disabled, onChange }: PickListAttrs, need: ClassNeed): m.Children {
	if (disabled || rankOf(ranked, need.needId) < 2) return null;

	return m(
		'button.needs-pick__up',
		{
			type: 'button',
			'aria-label': `${t('needs.pick.up')}: ${need.text}`,
			onclick: () => onChange(raise(ranked, need.needId)),
		},
		m(
			'svg',
			{ viewBox: '0 0 20 20', 'aria-hidden': 'true' },
			m('path', { d: 'M10 16V4M4.500 9.500L10 4l5.500 5.500' }),
		),
	);
}

function row(attrs: PickListAttrs, need: ClassNeed): m.Vnode {
	const { ranked, max, mineId, disabled, onChange } = attrs;
	const rank = rankOf(ranked, need.needId);

	return m('li.needs-pick__row', { key: need.needId }, [
		m(
			'button.needs-pick__need',
			{
				type: 'button',
				class: rank > 0 ? 'needs-pick__need--on' : '',
				'aria-pressed': String(rank > 0),
				'data-testid': 'need-row',
				disabled,
				onclick: () => onChange(toggleRank(ranked, need.needId, max)),
			},
			[
				m('span.needs-pick__number', needNumber(need.needId)),
				m('span.needs-pick__text', { dir: 'auto' }, need.text),
				need.needId === mineId ? m('span.needs-pick__mine', t('needs.pick.mine')) : null,
				m(
					'span.needs-pick__rank',
					rank > 0 ? { role: 'img', 'aria-label': t('needs.pick.place', { n: rank }) } : {},
					rank > 0 ? String(rank) : '',
				),
			],
		),
		upButton(attrs, need),
	]);
}

/** What is left to do, in one line. */
export function pickHint(picked: number, max: number, count: number): string {
	if (picked < max) return t('needs.pick.left', { n: max - picked });

	return count > max ? t('needs.pick.replace', { n: max }) : '';
}

interface PickListState {
	/** The button that had the focus before the rows moved. */
	focused: HTMLElement | null;
}

export const PickList: m.Component<PickListAttrs, PickListState> = {
	/** A row that moves up loses the focus in the browser, so it is given back. */
	onbeforeupdate({ state }, { dom }) {
		const active = document.activeElement;
		state.focused = active instanceof HTMLElement && dom.contains(active) ? active : null;

		return true;
	},
	onupdate({ dom, state: { focused } }) {
		if (!focused || document.activeElement === focused) return;
		if (dom.contains(focused)) focused.focus({ preventScroll: true });
	},
	view({ attrs }) {
		const { needs, ranked } = attrs;

		return m(
			'ul.needs-pick',
			picksFirst(needs, ranked).map((need) => row(attrs, need)),
		);
	},
};
