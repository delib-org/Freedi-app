import m from 'mithril';

/**
 * The top of a plan block: its title and, always visible under it, one or two
 * lines on what it is for (Trello DMMTEOlR). `id` is the heading's id, which the
 * block's aria-labelledby points at. `sectionHead` is an h2; inside a numbered
 * part (planParts.ts) the blocks are h3 (`subHead`) so the headings stay in order.
 */
export function sectionHead(id: string, title: string, purpose: string): m.Children {
	return [m('h2.plan__section-title', { id }, title), m('p.plan__help', purpose)];
}

export function subHead(id: string, title: string, purpose: string): m.Children {
	return [m('h3.plan__sub-title', { id }, title), m('p.plan__help', purpose)];
}
