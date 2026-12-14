import m from 'mithril';

/**
 * Pieces the explanation page and the model page share (IA 14): the heading
 * takes focus on entry, and the student's back control is the first thing on
 * the page.
 */

export function focusHeading(vnode: m.VnodeDOM): void {
	(vnode.dom as HTMLElement).focus({ preventScroll: true });
}

/** The student's way back: a plain link, first in the page. */
export function pageBack(href: string, label: string): m.Children {
	return m(m.route.Link, { class: 'estimate-page__back', href, 'data-testid': 'estimate-back' }, [
		m('span.estimate-page__back-chevron', { 'aria-hidden': 'true' }, '‹'),
		m('span', label),
	]);
}
