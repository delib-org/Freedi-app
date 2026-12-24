import m from 'mithril';
import { SIDE_MAX, SIDE_MIN, campOf } from '@freedi/shared-types';
import { isRTL, t } from '@/lib/i18n';
import { sideWordKey } from '@/views/student/c2/c2Helpers';

/**
 * The side slider (UX §7): a native `<input type=range dir=ltr>` over a custom
 * two-colour track, a character at each end, a 48 px thumb and a live word
 * label that is also the `aria-valuetext`. Under each name, the side's claim
 * when the teacher wrote one. Side A is always the left end (`dir=ltr`) so the
 * sides never swap under RTL. Props in, events out.
 */
export interface SideSliderAttrs {
	value: number;
	nameA: string;
	nameB: string;
	claimA?: string | null;
	claimB?: string | null;
	onInput: (value: number) => void;
	/** Distance between two stops of the thumb; 1 (the default) is a smooth slider. */
	step?: number;
	/** The coloured shape alone, as on the projector; else each shape carries its name's first letter. */
	plainMarks?: boolean;
	/** Read-only: the sides are locked (the thumb shows the saved side). */
	disabled?: boolean;
}

function character(
	side: 'a' | 'b',
	name: string,
	claim: string | null | undefined,
	plain: boolean | undefined,
): m.Vnode {
	return m(`.side-slider__character.side-slider__character--${side}`, [
		m(
			'span.side-slider__face',
			{ 'aria-hidden': 'true' },
			plain ? '' : (Array.from(name)[0] ?? ''),
		),
		m('span.side-slider__name', name),
		claim ? m('p.side-slider__claim', { dir: 'auto' }, claim) : null,
	]);
}

export const SideSlider: m.Component<SideSliderAttrs> = {
	view({ attrs }) {
		const { value, nameA, nameB, claimA, claimB, onInput, disabled, plainMarks } = attrs;
		const word = t(sideWordKey(value), {
			name: sideWordKey(value) === 'side.near_a' ? nameA : nameB,
		});

		// `data-camp`: where the thumb stands, so a look can draw the thumb as that side's mark.
		return m('.side-slider', { dir: 'ltr', 'data-camp': campOf(value) }, [
			m('.side-slider__ends', [
				character('a', nameA, claimA, plainMarks),
				character('b', nameB, claimB, plainMarks),
			]),
			m('.side-slider__field', [
				m('.side-slider__track', { 'aria-hidden': 'true' }, [
					m('span.side-slider__half.side-slider__half--a'),
					m('span.side-slider__tick'),
					m('span.side-slider__half.side-slider__half--b'),
				]),
				m('input.side-slider__input', {
					type: 'range',
					'data-testid': 'side-slider',
					min: SIDE_MIN,
					max: SIDE_MAX,
					step: attrs.step ?? 1,
					value,
					'aria-label': t('side.aria', { a: nameA, b: nameB }),
					'aria-valuetext': word,
					disabled: disabled === true,
					oninput: (e: Event) => onInput(Number((e.target as HTMLInputElement).value)),
				}),
			]),
			m('.side-slider__word', { 'aria-hidden': 'true', dir: isRTL() ? 'rtl' : 'ltr' }, word),
		]);
	},
};
