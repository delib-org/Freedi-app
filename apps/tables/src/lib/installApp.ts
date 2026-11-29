import { logError } from '@freedi/shared-utils';
import { decideInstallMode, isIosDevice } from '@/logic/installPrompt';
import type { InstallMode } from '@/logic/installPrompt';
import { safeStorage } from '@/lib/safeStorage';

/** `beforeinstallprompt` is not in lib.dom: Chrome and Edge only. */
interface BeforeInstallPromptEvent extends Event {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISSED_KEY = 'freedi_tables_install_dismissed';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let onChange: () => void = () => undefined;

function isStandalone(): boolean {
	const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;

	if (iosStandalone) return true;

	return (
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(display-mode: standalone)').matches
	);
}

function wasDismissed(): boolean {
	return safeStorage.getItem(DISMISSED_KEY) === '1';
}

/**
 * Start listening. Called once at boot: the browser fires `beforeinstallprompt`
 * early, and an event nobody caught is gone.
 */
export function startInstallListener(onStateChange: () => void): void {
	onChange = onStateChange;
	window.addEventListener('beforeinstallprompt', (event) => {
		// Keep the event so the host's own button can show the browser's dialog later.
		event.preventDefault();
		deferredPrompt = event as BeforeInstallPromptEvent;
		onChange();
	});
	window.addEventListener('appinstalled', () => {
		installed = true;
		deferredPrompt = null;
		onChange();
	});
}

export function getInstallMode(): InstallMode {
	return decideInstallMode({
		standalone: isStandalone(),
		promptAvailable: deferredPrompt !== null,
		isIos: isIosDevice({
			userAgent: navigator.userAgent,
			platform: navigator.platform,
			maxTouchPoints: navigator.maxTouchPoints,
		}),
		dismissed: wasDismissed(),
		installed,
	});
}

/** Show the browser's install dialog. The event works once, so it is dropped either way. */
export async function promptInstall(): Promise<void> {
	const pending = deferredPrompt;

	if (!pending) return;
	deferredPrompt = null;
	try {
		await pending.prompt();
		await pending.userChoice;
	} catch (error) {
		logError(error, { operation: 'tables.installApp.promptInstall' });
	}
	onChange();
}

/** Remember on this browser that the host does not want the offer. */
export function dismissInstall(): void {
	safeStorage.setItem(DISMISSED_KEY, '1');
	onChange();
}
