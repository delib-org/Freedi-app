/**
 * Keeps the screen on while a turn runs.
 *
 * The browser drops the lock whenever the page is hidden (another app, the
 * screen locked by hand), so while a turn wants it, it is asked for again each
 * time the page becomes visible.
 */

let sentinel: WakeLockSentinel | null = null;
let wanted = false;
let listening = false;

export function isWakeLockSupported(): boolean {
	return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

async function request(): Promise<void> {
	if (!isWakeLockSupported() || document.visibilityState !== 'visible') return;
	if (sentinel && !sentinel.released) return;
	try {
		sentinel = await navigator.wakeLock.request('screen');
	} catch (error: unknown) {
		// Battery saver or a policy refused it; the turn still runs.
		console.info('timer.wakeLock: screen lock refused', error);
		sentinel = null;
	}
}

function onVisibility(): void {
	if (wanted && document.visibilityState === 'visible') void request();
}

export function keepScreenOn(): void {
	wanted = true;
	if (!listening) {
		document.addEventListener('visibilitychange', onVisibility);
		listening = true;
	}
	void request();
}

export function letScreenSleep(): void {
	wanted = false;
	const held = sentinel;

	sentinel = null;
	if (held && !held.released) void held.release().catch(() => undefined);
}

export function isHoldingScreen(): boolean {
	return sentinel !== null && !sentinel.released;
}
