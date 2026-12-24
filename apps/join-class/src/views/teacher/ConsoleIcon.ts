import m from 'mithril';

/**
 * Small line icons for the teacher's screens (24 grid, stroke = currentColor).
 * Decorative: the label next to each icon carries the meaning. Inline SVG is
 * not mirrored by the browser in RTL, so the play triangle keeps its direction.
 */

export type ConsoleIconName =
	| 'play'
	| 'pause'
	| 'stop'
	| 'lock'
	| 'eye'
	| 'check'
	| 'sort'
	| 'barChart'
	| 'ballot'
	| 'shuffle'
	| 'reset'
	| 'home'
	| 'archive'
	| 'trash'
	| 'more'
	| 'plus'
	| 'pencil'
	| 'users'
	| 'calendar'
	| 'listChecks'
	| 'book'
	| 'sparkles'
	| 'imageOff';

interface ShapeSpec {
	tag: 'path' | 'rect';
	attrs: Record<string, string>;
}

const path = (d: string): ShapeSpec => ({ tag: 'path', attrs: { d } });
const rect = (x: string, y: string, width: string, height: string, rx = '1'): ShapeSpec => ({
	tag: 'rect',
	attrs: { x, y, width, height, rx },
});

const SHAPES: Record<ConsoleIconName, readonly ShapeSpec[]> = {
	play: [path('M7 4.5v15l12-7.5z')],
	pause: [rect('6', '4', '4', '16'), rect('14', '4', '4', '16')],
	stop: [rect('5', '5', '14', '14', '2')],
	lock: [rect('4', '11', '16', '10', '2'), path('M8 11V7a4 4 0 0 1 8 0v4')],
	eye: [
		path('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z'),
		path('M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'),
	],
	check: [path('M20 6 9 17l-5-5')],
	sort: [path('m21 16-4 4-4-4'), path('M17 20V4'), path('m3 8 4-4 4 4'), path('M7 4v16')],
	barChart: [path('M3 3v18h18'), path('M18 17V9'), path('M13 17V5'), path('M8 17v-3')],
	ballot: [
		path('m9 12 2 2 4-4'),
		path('M5 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12H5z'),
		path('M22 19H2'),
	],
	shuffle: [
		path('M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22'),
		path('m18 2 4 4-4 4'),
		path('M2 6h1.9c1.5 0 2.9.9 3.6 2.2'),
		path('M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8'),
		path('m18 14 4 4-4 4'),
	],
	home: [
		path('m3 10.5 9-7.5 9 7.5'),
		path('M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5'),
		path('M10 21v-6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v6'),
	],
	reset: [path('M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'), path('M3 3v5h5')],
	archive: [
		rect('2', '3', '20', '5'),
		path('M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8'),
		path('M10 12h4'),
	],
	trash: [
		path('M3 6h18'),
		path('M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2'),
		path('M5.5 6 6.4 20a1 1 0 0 0 1 1h9.2a1 1 0 0 0 1-1L18.5 6'),
		path('M10 11v5'),
		path('M14 11v5'),
	],
	more: [path('M5 12h.01'), path('M12 12h.01'), path('M19 12h.01')],
	plus: [path('M12 5v14'), path('M5 12h14')],
	pencil: [path('M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z'), path('m14.5 7.5 3 3')],
	users: [
		path('M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2'),
		path('M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'),
		path('M22 21v-2a4 4 0 0 0-3-3.87'),
		path('M16 3.13a4 4 0 0 1 0 7.75'),
	],
	calendar: [rect('3', '5', '18', '16', '2'), path('M3 10h18'), path('M8 3v4'), path('M16 3v4')],
	book: [
		path('M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z'),
		path('M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5'),
	],
	sparkles: [
		path('M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z'),
		path('M19 15v4'),
		path('M17 17h4'),
	],
	imageOff: [
		rect('3', '3', '18', '18', '2'),
		path('m21 15-5-5L5 21'),
		path('M9 8h.01'),
		path('m3 3 18 18'),
	],
	listChecks: [path('m3 7 2 2 4-4'), path('m3 17 2 2 4-4'), path('M13 7h8'), path('M13 17h8')],
};

/** An icon beside a word, as the children of a button or link: the word carries the meaning. */
export function iconLabel(name: ConsoleIconName, label: string): m.Children {
	return [icon(name), m('span', label)];
}

export function icon(name: ConsoleIconName): m.Vnode {
	return m(
		'svg.console-icon',
		{
			viewBox: '0 0 24 24',
			fill: 'none',
			stroke: 'currentColor',
			'stroke-width': '2',
			'stroke-linecap': 'round',
			'stroke-linejoin': 'round',
			'aria-hidden': 'true',
			focusable: 'false',
		},
		// A fresh attrs object per draw: Mithril warns (once per element per redraw) when one is reused.
		SHAPES[name].map((shape) => m(shape.tag, { ...shape.attrs })),
	);
}
