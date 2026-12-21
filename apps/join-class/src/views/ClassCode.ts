import m from 'mithril';
import { ensureUser } from '@/lib/user';
import { normalizeClassCode, resolveClassCode } from '@/lib/lesson';
import { SplashLoader } from '@/views/Splash';
import { isTooManyTries } from '@/lib/tooManyTries';
import { requestServiceWorkerAfterEntry } from '@/lib/serviceWorker';
import { beginEntry, cancelEntry, failEntry, markEntryStage } from '@/lib/entryTrace';
import { restartEntryProgress, setEntryHandlers, startEntryProgress } from '@/lib/entryProgress';
import type { DoorError } from '@/views/FrontDoor';

/**
 * `/c/:code` - a student types the six digits (or scans the QR); the code is
 * resolved and this route is replaced with the lesson `/m/:mid`. It has no
 * screen of its own: an unknown code (or a lookup that failed, e.g. no network)
 * goes back to the front door with the code filled in and the reason flagged,
 * so there is never a dead end.
 *
 * The wait is the entry's loading screen (lib/entryProgress.ts): after 40 seconds it offers
 * "try again", which really starts over, and after 55 it gives up as "no connection".
 */

function backToDoor(code: string | null, error: DoorError): void {
	m.route.set('/', code ? { code, error } : { error }, { replace: true });
}

/** Bumped by every attempt and by leaving the screen: an attempt that wakes up under an older number stops there. */
let attempt = 0;
let releaseHandlers: (() => void) | null = null;

async function resolve(): Promise<void> {
	const mine = ++attempt;
	const stale = (): boolean => mine !== attempt;
	const raw = m.route.param('code');
	const code = typeof raw === 'string' ? normalizeClassCode(raw) : null;
	// A typed code starts an entry here; a scanned one started at script start and this is a no-op.
	beginEntry('typedCode');
	requestServiceWorkerAfterEntry();
	startEntryProgress();
	if (!code) {
		cancelEntry();
		backToDoor(null, 'unknown');

		return;
	}
	try {
		await ensureUser();
		if (stale()) return;
		const mainId = await resolveClassCode(code);
		if (stale()) return;
		markEntryStage('codeResolved');
		if (mainId) {
			m.route.set(`/m/${mainId}`, undefined, { replace: true });

			return;
		}
		cancelEntry();
		backToDoor(code, 'unknown');
	} catch (err) {
		if (stale()) return;
		failEntry('error');
		if (isTooManyTries(err)) {
			backToDoor(code, 'tooMany');

			return;
		}
		console.error('[ClassCode] resolve failed:', err);
		backToDoor(code, 'offline');
	}
}

/** The wait ran out: this attempt is dropped, whatever it answers later, and the door says "no connection". */
function giveUpWaiting(): void {
	attempt++;
	const raw = m.route.param('code');
	backToDoor(typeof raw === 'string' ? normalizeClassCode(raw) : null, 'offline');
}

function retryWaiting(): void {
	restartEntryProgress();
	void resolve();
}

export const ClassCode: m.Component = {
	oninit() {
		releaseHandlers = setEntryHandlers({ retry: retryWaiting, giveUp: giveUpWaiting });
		void resolve();
	},

	onremove() {
		attempt++;
		releaseHandlers?.();
		releaseHandlers = null;
	},

	view() {
		return m(SplashLoader);
	},
};
