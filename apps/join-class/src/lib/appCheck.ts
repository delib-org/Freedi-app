import { getToken, initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import type { FirebaseApp } from 'firebase/app';
import { logError } from '@freedi/shared-utils';
import { entryKindOfPath, markAppCheckOutcome, onEntryEnd } from './entryTrace';
import { PRODUCTION_HOSTS } from './appCheckHosts';
import { APP_CHECK_CAP_MS, TOKEN_EXPIRY_MARGIN_MS, capTokenWait } from './appCheckCap';

/**
 * Firebase App Check for Class, after apps/tables/src/lib/appCheck.ts. Every request then
 * carries a token saying it came from this app on its real domain. The servers do not
 * enforce it yet (pen test 2026-11-30, L-2): first the logs must show that every phone
 * sends one, so a failure here must never stop the app.
 * The reCAPTCHA v3 key is public by design: it only works on the domains added to it.
 */
const RECAPTCHA_SITE_KEY: string =
	import.meta.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY || '6LdJdS0sAAAAAG-UGQ9QEzNAcHgYKS7QzTKkqJMn';

export type AppCheckMode = 'production' | 'off';

/** Production hosts verify with reCAPTCHA; localhost (emulators) and previews are left alone. */
export function appCheckModeFor(hostname: string): AppCheckMode {
	return PRODUCTION_HOSTS.includes(hostname) ? 'production' : 'off';
}

/** The SDK's own `getToken` of a provider: public in behaviour, but left out of its typings (`@internal`). */
interface ProviderToken {
	token: string;
	expireTimeMillis?: number;
}

interface ProviderWithGetToken {
	getToken: (isLimitedUse?: boolean) => Promise<ProviderToken>;
}

/**
 * A student who is getting in neither waits for App Check nor downloads it. On slow 3G (production,
 * 2026-12-22) all 35 phones of a class waited the whole cap and went in without a token, while
 * Google's script took the network from the game. It starts this long after the entry
 * ended, so it does not compete with the student's first action either.
 */
export const APP_CHECK_AFTER_ENTRY_MS = 15_000;
/** On a student's page a request never waits: it carries a token once there is one. */
const NO_WAIT_MS = 0;

let startLater: (() => void) | null = null;

/** Call once the entry has begun (index.ts): App Check starts a while after it ends. */
export function startAppCheckAfterEntry(): void {
	onEntryEnd(() => {
		window.setTimeout(() => {
			startLater?.();
			startLater = null;
		}, APP_CHECK_AFTER_ENTRY_MS);
	});
}

/**
 * The reCAPTCHA provider, with entry waiting at most `APP_CHECK_CAP_MS` for a token (T1, see
 * lib/appCheckCap.ts for how and why this is safe, and for the warning about server enforcement).
 */
function cappedProvider(isStudent: boolean): ReCaptchaV3Provider {
	const provider = new ReCaptchaV3Provider(RECAPTCHA_SITE_KEY);
	const inner = provider as unknown as ProviderWithGetToken;
	const real = inner.getToken.bind(provider);
	inner.getToken = capTokenWait(real, {
		capMs: isStudent ? NO_WAIT_MS : APP_CHECK_CAP_MS,
		onOutcome: markAppCheckOutcome,
		isFresh: (token) =>
			typeof token.expireTimeMillis !== 'number' ||
			token.expireTimeMillis - Date.now() > TOKEN_EXPIRY_MARGIN_MS,
	});

	return provider;
}

/**
 * Call before any other Firebase service is created, so their first requests carry a token. On a
 * student's page it only marks App Check for later: creating it already downloads Google's script,
 * and the other services pick it up whenever it appears.
 */
export function initializeClassAppCheck(app: FirebaseApp): void {
	if (typeof window === 'undefined') return;

	if (appCheckModeFor(window.location.hostname) === 'off') {
		markAppCheckOutcome('off');

		return;
	}
	if (entryKindOfPath(window.location.pathname) === null) {
		start(app, false);

		return;
	}
	markAppCheckOutcome('deferred');
	startLater = () => start(app, true);
}

function start(app: FirebaseApp, isStudent: boolean): void {
	try {
		const appCheck = initializeAppCheck(app, {
			provider: cappedProvider(isStudent),
			isTokenAutoRefreshEnabled: true,
		});
		// The SDK shares this request with the first call that needs a token. The outcome is for the
		// entry trace, which keeps the first one it is told.
		void getToken(appCheck).then(
			(result) => markAppCheckOutcome(result.token ? 'token' : 'failed'),
			() => markAppCheckOutcome('failed'),
		);
	} catch (error) {
		logError(error, { operation: 'joinClass.appCheck.initialize', metadata: { isStudent } });
		markAppCheckOutcome('failed');
	}
}
