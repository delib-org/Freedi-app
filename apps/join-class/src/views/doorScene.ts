import m from 'mithril';
import { WizColLockup } from '@/components/WizColLockup';

/**
 * What the two doors share (styles/doors/_scene.scss): the voices in the sky and
 * the lit sign with the logo. Decoration only, hidden from screen readers; the
 * logo carries the name.
 */

/** One orb per colour of the logo's balls; their places and sizes are in the stylesheet. */
const VOICES = [1, 2, 3, 4, 5, 6] as const;

/** Matches the sign's widths in _scene.scss: the phone's, then the wide screen's. */
const SIGN_SIZES =
	'(min-width: 1600px) 340px, (min-width: 900px) 280px, (min-width: 600px) 220px, 180px';

export function doorSky(): m.Vnode {
	return m(
		'.door-sky',
		{ 'aria-hidden': 'true' },
		VOICES.map((voice) => m(`span.door-sky__orb.door-sky__orb--${voice}`, { key: voice })),
	);
}

export function doorSign(): m.Vnode {
	return m(
		'header.door-sign',
		m(WizColLockup, { className: 'door-sign__logo', sizes: SIGN_SIZES }),
	);
}
