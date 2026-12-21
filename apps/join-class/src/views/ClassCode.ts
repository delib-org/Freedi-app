import m from 'mithril';
import { ensureUser } from '@/lib/user';
import { normalizeClassCode, resolveClassCode } from '@/lib/lesson';
import { SplashLoader } from '@/views/Splash';
import { isTooManyTries } from '@/lib/tooManyTries';
import { beginEntry, cancelEntry, failEntry, markEntryStage } from '@/lib/entryTrace';
import type { DoorError } from '@/views/FrontDoor';

/**
 * `/c/:code` - a student types the six digits (or scans the QR); the code is
 * resolved and this route is replaced with the lesson `/m/:mid`. It has no
 * screen of its own: an unknown code (or a lookup that failed, e.g. no network)
 * goes back to the front door with the code filled in and the reason flagged,
 * so there is never a dead end.
 */

function backToDoor(code: string | null, error: DoorError): void {
	m.route.set('/', code ? { code, error } : { error }, { replace: true });
}

async function resolve(): Promise<void> {
	const raw = m.route.param('code');
	const code = typeof raw === 'string' ? normalizeClassCode(raw) : null;
	// A typed code starts an entry here; a scanned one started at script start and this is a no-op.
	beginEntry('typedCode');
	if (!code) {
		cancelEntry();
		backToDoor(null, 'unknown');

		return;
	}
	try {
		await ensureUser();
		const mainId = await resolveClassCode(code);
		markEntryStage('codeResolved');
		if (mainId) {
			m.route.set(`/m/${mainId}`, undefined, { replace: true });

			return;
		}
		cancelEntry();
		backToDoor(code, 'unknown');
	} catch (err) {
		failEntry('error');
		if (isTooManyTries(err)) {
			backToDoor(code, 'tooMany');

			return;
		}
		console.error('[ClassCode] resolve failed:', err);
		backToDoor(code, 'offline');
	}
}

export const ClassCode: m.Component = {
	oninit() {
		void resolve();
	},

	view() {
		return m(SplashLoader);
	},
};
