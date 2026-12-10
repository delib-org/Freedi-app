/**
 * The browser side of the install offer: catches `beforeinstallprompt`,
 * remembers on the device that the sheet was shown, and opens the browser's
 * own install dialog. The decision itself is logic/installOffer.ts.
 */

import { decideInstallOffer, isIosDevice, type InstallOffer } from '../logic/installOffer';
import type { StorageLike } from './prefs';

/** `beforeinstallprompt` is not in lib.dom: Chrome and Edge only. */
interface BeforeInstallPromptEvent extends Event {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const OFFERED_KEY = 'timer.installOffered';

export interface InstallApp {
	offer(): InstallOffer;
	/** The sheet was shown and closed: never offer again on this device. */
	markOffered(): void;
	/** Show the browser's install dialog. The event works once, so it is dropped either way. */
	promptInstall(): Promise<void>;
}

function isStandalone(): boolean {
	if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true;

	return (
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(display-mode: standalone)').matches
	);
}

function readOffered(storage: StorageLike | null): boolean {
	try {
		return storage?.getItem(OFFERED_KEY) === '1';
	} catch {
		return false;
	}
}

/** Start listening at boot: the browser fires `beforeinstallprompt` early, and an event nobody caught is gone. */
export function startInstallApp(storage: StorageLike | null, onChange: () => void): InstallApp {
	let deferred: BeforeInstallPromptEvent | null = null;
	let installed = false;
	// Held in memory too, so blocked storage still shows the sheet only once per visit.
	let offered = readOffered(storage);

	window.addEventListener('beforeinstallprompt', (event) => {
		// Keep the event so our own button can open the browser's dialog.
		event.preventDefault();
		deferred = event as BeforeInstallPromptEvent;
		onChange();
	});
	window.addEventListener('appinstalled', () => {
		installed = true;
		deferred = null;
		onChange();
	});

	return {
		offer: () =>
			decideInstallOffer({
				standalone: isStandalone(),
				promptAvailable: deferred !== null,
				isIos: isIosDevice({
					userAgent: navigator.userAgent,
					platform: navigator.platform,
					maxTouchPoints: navigator.maxTouchPoints,
				}),
				offered,
				installed,
			}),
		markOffered() {
			offered = true;
			try {
				storage?.setItem(OFFERED_KEY, '1');
			} catch {
				// Storage blocked: the offer ends for this visit only.
			}
		},
		async promptInstall() {
			const pending = deferred;

			if (!pending) return;
			deferred = null;
			try {
				await pending.prompt();
				await pending.userChoice;
			} catch (error) {
				// No backend or error logger in the Timer: the browser dialog simply did not open.
				console.info('timer.installApp.promptInstall: dialog did not open', error);
			}
		},
	};
}
