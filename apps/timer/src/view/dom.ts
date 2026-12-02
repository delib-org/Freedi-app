export function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className: string,
	text?: string,
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);

	node.className = className;
	if (text !== undefined) node.textContent = text;

	return node;
}

export function button(className: string, text?: string): HTMLButtonElement {
	const node = el('button', className, text);

	node.type = 'button';

	return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A 24px stroke icon from path data. Decorative: the button carries the name. */
export function icon(paths: readonly string[]): SVGSVGElement {
	const svg = document.createElementNS(SVG_NS, 'svg');

	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('class', 'timer__icon');
	for (const d of paths) {
		const path = document.createElementNS(SVG_NS, 'path');

		path.setAttribute('d', d);
		svg.append(path);
	}

	return svg;
}

export const ICONS = {
	settings: [
		'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
		'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
	],
	minus: ['M5 12h14'],
	plus: ['M12 5v14', 'M5 12h14'],
	pause: ['M9 5v14', 'M15 5v14'],
	play: ['M7 4.5v15l12-7.5Z'],
	reset: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5'],
	close: ['M6 6l12 12', 'M18 6 6 18'],
	back: ['M15 6l-6 6 6 6'],
	layers: ['M12 3 3 8l9 5 9-5-9-5Z', 'M3 13l9 5 9-5'],
} as const;
