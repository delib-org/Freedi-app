/**
 * What the "install app" offer on host screens should be, given the browser.
 * Pure: the browser facts are gathered in lib/installApp.ts and passed in.
 */
export type InstallMode = 'none' | 'prompt' | 'ios-hint';

export interface InstallFacts {
	/** Already running as an installed app (display-mode: standalone, or iOS navigator.standalone). */
	standalone: boolean;
	/** The browser fired `beforeinstallprompt` and the event is still usable. */
	promptAvailable: boolean;
	/** iPhone / iPad: no install event exists, so a hint is all we can give. */
	isIos: boolean;
	/** The host closed the offer on this browser. */
	dismissed: boolean;
	/** `appinstalled` fired in this visit. */
	installed: boolean;
}

export interface NavigatorFacts {
	userAgent: string;
	platform: string;
	maxTouchPoints: number;
}

export function decideInstallMode(facts: InstallFacts): InstallMode {
	if (facts.standalone || facts.installed || facts.dismissed) return 'none';
	if (facts.promptAvailable) return 'prompt';
	if (facts.isIos) return 'ios-hint';

	return 'none';
}

/** iPhone, iPod and iPad. Since iPadOS 13 an iPad calls itself a Mac, but only an iPad has a touch screen. */
export function isIosDevice(nav: NavigatorFacts): boolean {
	if (/iPhone|iPad|iPod/i.test(nav.userAgent)) return true;

	return nav.platform === 'MacIntel' && nav.maxTouchPoints > 1;
}
