import m from 'mithril';
import type { ClassNeed } from '@freedi/shared-types';
import '@/styles/needs/pick.scss';
import { t } from '@/lib/i18n';
import { moveTo, picksFirst, rankOf, toggleRank } from '@/lib/needs/pickRanking';
import { offsetOf, startRowDrag } from '@/lib/needs/rankDrag';
import type { RowDrag } from '@/lib/needs/rankDrag';

/**
 * The class's needs to pick from: a tap picks, and the picks rise to the top in their order. A
 * pick is dragged by its handle to another place; on a keyboard the arrows move it.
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

interface PickListState {
	/** The button that had the focus before the rows moved. */
	focused: HTMLElement | null;
	/** The pick a finger carries now. */
	drag?: RowDrag | null;
	stopDrag?: () => void;
}

const ARROWS: Record<string, number> = { ArrowUp: -1, ArrowDown: 1 };

function startDrag(
	event: PointerEvent,
	{ ranked, onChange }: PickListAttrs,
	state: PickListState,
	needId: string,
): void {
	if (state.drag || event.button > 0) return;
	const handle = event.currentTarget as HTMLElement;
	const list = handle.closest('.needs-pick');
	if (!list) return;
	// The picks are the first rows, in their order.
	const rows = [...list.querySelectorAll<HTMLElement>('.needs-pick__row')].slice(0, ranked.length);
	state.stopDrag = startRowDrag(event, handle, rows, ranked.indexOf(needId), {
		onMove: (drag) => {
			state.drag = drag;
			m.redraw();
		},
		onEnd: (to) => {
			const moved = state.drag && to !== null && to !== state.drag.from;
			state.drag = null;
			state.stopDrag = undefined;
			if (moved) onChange(moveTo(ranked, needId, to));
			m.redraw();
		},
	});
}

function grip(attrs: PickListAttrs, state: PickListState, need: ClassNeed): m.Children {
	const { ranked, disabled, onChange } = attrs;
	const place = ranked.indexOf(need.needId);
	if (disabled || place < 0 || ranked.length < 2) return null;

	return m(
		'button.needs-pick__grip',
		{
			type: 'button',
			'data-testid': 'need-grip',
			'aria-label': `${t('needs.pick.move')}: ${need.text}`,
			onpointerdown: (event: PointerEvent) => startDrag(event, attrs, state, need.needId),
			onkeydown: (event: KeyboardEvent) => {
				const by = ARROWS[event.key];
				if (!by) return;
				event.preventDefault();
				onChange(moveTo(ranked, need.needId, place + by));
			},
		},
		m('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' }, m('path', { d: 'M4 7h12M4 13h12' })),
	);
}

function row(attrs: PickListAttrs, state: PickListState, need: ClassNeed): m.Vnode {
	const { ranked, max, mineId, disabled, onChange } = attrs;
	const rank = rankOf(ranked, need.needId);

	const offset = state.drag && rank > 0 ? offsetOf(state.drag, rank - 1) : 0;
	const held = state.drag?.from === rank - 1;

	return m(
		'li.needs-pick__row',
		{
			key: need.needId,
			class: held ? 'needs-pick__row--held' : '',
			style: { transform: offset ? `translateY(${offset}px)` : '' },
		},
		[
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
			grip(attrs, state, need),
		],
	);
}

/** What is left to do, in one line. */
export function pickHint(picked: number, max: number, count: number): string {
	const drag = picked > 1 ? t('needs.pick.drag') : '';
	if (picked < max)
		return [t('needs.pick.left', { n: max - picked }), drag].filter(Boolean).join(' · ');

	return [drag, count > max ? t('needs.pick.replace', { n: max }) : ''].filter(Boolean).join(' · ');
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
	onremove({ state }) {
		state.stopDrag?.();
	},
	view({ attrs, state }) {
		const { needs, ranked } = attrs;

		return m(
			'ul.needs-pick',
			{ class: state.drag ? 'needs-pick--dragging' : '' },
			picksFirst(needs, ranked).map((need) => row(attrs, state, need)),
		);
	},
};
