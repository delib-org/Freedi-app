import '@/styles/feedback.scss';
import m from 'mithril';
import { feedbackWords, startFeedbackWords } from '@/lib/feedback/feedbackWords';
import { SURFACE_ATTRIBUTE } from '@/lib/surface';
import { onBeforeSignOut, onUserReplaced } from '@/lib/user';
import { FeedbackDialog } from './FeedbackDialog';
import { FeedbackTab, placeSoon } from './FeedbackTab';
import { resetFeedback } from './feedbackState';
import { isScreenBusy } from './tabPlacement';

/**
 * The feedback tab, on every screen but the projector (docs/ia/join-class-feedback.md).
 * Mounted beside the app, not inside a screen, so a step change keeps an open
 * form. Loaded after the page is idle (src/index.ts).
 */

function isProjector(): boolean {
	return document.documentElement.getAttribute(SURFACE_ATTRIBUTE) === 'projector';
}

/** Focus moves without a Mithril redraw; redraw only when it shows or hides the tab. */
function watchFocus(host: HTMLElement): void {
	let wasBusy = isScreenBusy(host);
	const check = (): void => {
		const isBusy = isScreenBusy(host);
		if (isBusy === wasBusy) return;
		wasBusy = isBusy;
		m.redraw();
	};
	// The next element is focused only after `focusout` has run.
	const checkSoon = (): void => void setTimeout(check, 0);
	document.addEventListener('focusin', checkSoon);
	document.addEventListener('focusout', checkSoon);
}

export async function mountFeedback(): Promise<void> {
	await startFeedbackWords();
	const host = document.createElement('div');
	document.body.appendChild(host);

	m.mount(host, {
		view() {
			const words = feedbackWords();
			if (!words || isProjector()) return null;

			return [isScreenBusy(host) ? null : m(FeedbackTab, { words }), m(FeedbackDialog, { words })];
		},
	});

	watchFocus(host);
	const placeTab = (): void => {
		const tab = host.querySelector<HTMLElement>('.feedback-tab');
		if (tab) placeSoon(tab);
	};
	window.addEventListener('resize', placeTab);
	// Other text comes under the tab. Caught on its way down: a panel's scroll does not bubble.
	document.addEventListener('scroll', placeTab, { capture: true, passive: true });
	onUserReplaced(resetFeedback);
	onBeforeSignOut(resetFeedback);
}
