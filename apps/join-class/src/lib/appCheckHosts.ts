/**
 * The hosts Class runs on for real. Only these verify with App Check (lib/appCheck.ts) and only
 * these open early connections to the App Check and reCAPTCHA servers (vite-plugin-preconnect.ts).
 * No imports, so the build config can read it too.
 */
export const PRODUCTION_HOSTS: readonly string[] = [
	'join-class.wizcol.com',
	'class.wizcol.com',
	'jc-wizcol.web.app',
	'jc-wizcol.firebaseapp.com',
];
