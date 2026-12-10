/**
 * Whether the "install the app" sheet should show, given the browser.
 * Pure: the browser facts are gathered in lib/installApp.ts and passed in.
 * The sheet shows once per device: closing it or installing ends the offer.
 */

export type InstallOffer = 'none' | 'prompt' | 'ios-hint';

export interface InstallFacts {
	/** Already running as an installed app (display-mode: standalone, or iOS navigator.standalone). */
	standalone: boolean;
	/** The browser fired `beforeinstallprompt` and the event is still usable. */
	promptAvailable: boolean;
	/** iPhone / iPad: no install event exists, so the steps are all we can give. */
	isIos: boolean;
	/** The sheet was already shown and closed on this device. */
	offered: boolean;
	/** `appinstalled` fired in this visit. */
	installed: boolean;
}

export interface NavigatorFacts {
	userAgent: string;
	platform: string;
	maxTouchPoints: number;
}

export function decideInstallOffer(facts: InstallFacts): InstallOffer {
	if (facts.standalone || facts.installed || facts.offered) return 'none';
	if (facts.promptAvailable) return 'prompt';
	if (facts.isIos) return 'ios-hint';

	return 'none';
}

/** iPhone, iPod and iPad. Since iPadOS 13 an iPad calls itself a Mac, but only an iPad has a touch screen. */
export function isIosDevice(nav: NavigatorFacts): boolean {
	if (/iPhone|iPad|iPod/i.test(nav.userAgent)) return true;

	return nav.platform === 'MacIntel' && nav.maxTouchPoints > 1;
}
