import { getToken, initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import type { AppCheck } from 'firebase/app-check';
import type { FirebaseApp } from 'firebase/app';
import { logError } from '@freedi/shared-utils';
import { markAppCheckOutcome } from './entryTrace';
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
 * The reCAPTCHA provider, with entry waiting at most `APP_CHECK_CAP_MS` for a token (T1, see
 * lib/appCheckCap.ts for how and why this is safe, and for the warning about server enforcement).
 */
function cappedProvider(): ReCaptchaV3Provider {
	const provider = new ReCaptchaV3Provider(RECAPTCHA_SITE_KEY);
	const inner = provider as unknown as ProviderWithGetToken;
	const real = inner.getToken.bind(provider);
	inner.getToken = capTokenWait(real, {
		capMs: APP_CHECK_CAP_MS,
		onOutcome: markAppCheckOutcome,
		isFresh: (token) =>
			typeof token.expireTimeMillis !== 'number' ||
			token.expireTimeMillis - Date.now() > TOKEN_EXPIRY_MARGIN_MS,
	});

	return provider;
}

/** Call before any other Firebase service is created. Returns null when skipped or failed. */
export function initializeClassAppCheck(app: FirebaseApp): AppCheck | null {
	if (typeof window === 'undefined') return null;

	const mode = appCheckModeFor(window.location.hostname);

	if (mode === 'off') {
		markAppCheckOutcome('off');

		return null;
	}

	try {
		const appCheck = initializeAppCheck(app, {
			provider: cappedProvider(),
			isTokenAutoRefreshEnabled: true,
		});
		// For the entry trace only: the SDK shares this request with the first call that needs a token.
		void getToken(appCheck).then(
			(result) => markAppCheckOutcome(result.token ? 'token' : 'failed'),
			() => markAppCheckOutcome('failed'),
		);

		return appCheck;
	} catch (error) {
		logError(error, { operation: 'joinClass.appCheck.initialize', metadata: { mode } });
		markAppCheckOutcome('failed');

		return null;
	}
}
