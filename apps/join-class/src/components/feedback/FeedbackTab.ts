import m from 'mithril';
import type { FeedbackWords } from '@/lib/feedback/feedbackWords';
import { hasDraft, openFeedback } from './feedbackState';
import { clearTopFor } from './tabPlacement';

/** The tab on the screen's end edge (the accessibility tab has the start edge). */

const SETTLE_MS = 300;

let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * A moment later, so the tab does not chase a step that is still drawing. A place that is
 * already waited for stands: a screen with a running clock redraws more often than SETTLE_MS,
 * and starting the wait again each time would never move the tab off the text.
 */
export function placeSoon(tab: HTMLElement): void {
	if (timer !== undefined) return;
	timer = setTimeout(() => {
		timer = undefined;
		if (!tab.isConnected) return;
		const top = clearTopFor(tab);
		tab.classList.toggle('feedback-tab--placed', top !== null);
		if (top !== null) tab.style.top = `${top}px`;
	}, SETTLE_MS);
}

/** A speech bubble with lines of text. */
const ICON = m.trust(
	'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/></svg>',
);

export const FeedbackTab: m.Component<{ words: FeedbackWords }> = {
	oncreate: ({ dom }) => placeSoon(dom as HTMLElement),
	onupdate: ({ dom }) => placeSoon(dom as HTMLElement),
	onremove() {
		clearTimeout(timer);
		timer = undefined;
	},
	view({ attrs: { words } }) {
		return m(
			'button.feedback-tab',
			{
				type: 'button',
				'aria-label': hasDraft() ? words.tabDraft : words.tab,
				'aria-haspopup': 'dialog',
				'data-testid': 'feedback-tab',
				onclick: openFeedback,
			},
			[
				ICON,
				m('span.feedback-tab__word', { 'aria-hidden': 'true' }, words.tab),
				hasDraft() ? m('span.feedback-tab__dot', { 'aria-hidden': 'true' }) : null,
			],
		);
	},
};
