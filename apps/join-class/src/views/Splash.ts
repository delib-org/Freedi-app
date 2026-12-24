import m from 'mithril';
import { t } from '@/lib/i18n';
import { currentEntryProgress, retryEntry } from '@/lib/entryProgress';
import type { EntryWord } from '@/lib/entryProgress';

/**
 * The loading screen is ONE element for the whole life of the page: the boot splash in index.html
 * (`#boot-splash`), which sits outside `#app`. A view that is still loading renders the empty
 * `SplashLoader` marker; the splash is on screen while `#app` is empty or holds that marker, and
 * hidden the moment any real view is there. Because nothing is ever redrawn in a second copy, the
 * hand-over from the HTML splash to the app has no jump and no animation restart.
 *
 * What changes while the student waits is written into two small live regions inside it, by two
 * Mithril roots mounted onto them (`mountBootSplash`): the stage in words, and, when the wait
 * grows long, the slow-network line and the "try again" button (lib/entryProgress.ts).
 */

const BOOT_ID = 'boot-splash';
const TEXT_ID = 'boot-text';
const EXTRA_ID = 'boot-extra';
const SLOT_CLASS = 'splash-slot';

export const SplashLoader: m.Component = {
	view() {
		return m(`.${SLOT_CLASS}`, { 'aria-hidden': 'true' });
	},
};

function wordKey(word: EntryWord): string {
	return `entry.${word}`;
}

/** The stage in words; before an entry is running, the plain "connecting". */
export const SplashText: m.Component = {
	view() {
		return t(wordKey(currentEntryProgress()?.word ?? 'connecting'));
	},
};

/** The slow-network line (after 15 s) and the "try again" button (after 40 s). */
export const SplashExtra: m.Component = {
	view() {
		const progress = currentEntryProgress();
		if (!progress?.slow) return null;

		return [
			m('p.boot-splash__slow', t('entry.slow')),
			progress.canRetry
				? m(
						'button.btn.btn--primary.boot-splash__retry',
						{ type: 'button', 'data-testid': 'entry-retry', onclick: retryEntry },
						t('entry.retry'),
					)
				: null,
		];
	},
};

/** Show the splash while the app has nothing of its own on the page, or only a loading marker. */
export function splashWanted(app: Element): boolean {
	return app.childElementCount === 0 || app.querySelector(`.${SLOT_CLASS}`) !== null;
}

/** Called once, when the dictionary is in: the live regions become Mithril's, the splash follows `#app`. */
export function mountBootSplash(app: HTMLElement): void {
	const boot = document.getElementById(BOOT_ID);
	const text = document.getElementById(TEXT_ID);
	const extra = document.getElementById(EXTRA_ID);
	if (!boot || !text || !extra) return;

	m.mount(text, SplashText);
	m.mount(extra, SplashExtra);
	const follow = (): void => {
		boot.hidden = !splashWanted(app);
	};
	new MutationObserver(follow).observe(app, { childList: true, subtree: true });
	follow();
}
