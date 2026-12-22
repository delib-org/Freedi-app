import m from 'mithril';

/**
 * The WizCol logo with its word, as the owner gave it: coloured balls flowing as
 * ribbons into one green arrow. It reads left to right in every language, so it is
 * never mirrored, and it is drawn on white (the file has no transparency: the blue
 * and green word does not read on the night sky).
 *
 * Two widths, picked by the browser from `sizes`; the intrinsic size is on the
 * element, so the box is reserved before the file arrives and nothing jumps.
 */

/** The files in public/: 360 x 230 and 560 x 358, both cut from the same crop. */
const INTRINSIC_WIDTH = 360;
const INTRINSIC_HEIGHT = 230;
const SMALL_SOURCE = '/wizcol-lockup-360.webp';
const SOURCES = '/wizcol-lockup-360.webp 360w, /wizcol-lockup-560.webp 560w';

interface WizColLockupAttrs {
	className: string;
	/** The widths the CSS draws it at, as a `sizes` list. Left out for a small mark: the small file then. */
	sizes?: string;
	/** A mark at the end of a page waits until it is near. */
	loading?: 'eager' | 'lazy';
}

export const WizColLockup: m.Component<WizColLockupAttrs> = {
	view(vnode) {
		const { className, sizes, loading = 'eager' } = vnode.attrs;

		return m(`img.wizcol-logo.${className}`, {
			src: SMALL_SOURCE,
			srcset: sizes ? SOURCES : undefined,
			sizes,
			loading,
			alt: 'WizCol',
			width: INTRINSIC_WIDTH,
			height: INTRINSIC_HEIGHT,
			decoding: 'async',
		});
	},
};
