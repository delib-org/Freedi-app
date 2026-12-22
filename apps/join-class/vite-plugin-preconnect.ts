import type { Plugin } from 'vite';
import { PRODUCTION_HOSTS } from './src/lib/appCheckHosts';

/**
 * Early connections for a student entry (S5).
 *
 * Each new host costs a DNS lookup, a TCP connection and a TLS handshake: three round trips that a
 * phone on a weak school network pays one host after the other once the script runs. Doing them
 * while the bundle downloads takes them off the critical path. `index.html` already warms
 * Firestore and the two sign-in hosts; this adds the hosts the entry waits on next:
 *
 *   functions   `https://me-west1-<project>.cloudfunctions.net`, where `classResolveCode` is called
 *               (the SDK builds this URL from the region and the project id, so it is taken from the
 *               same env the bundle is built with);
 *   database    the realtime database host of the server clock (S4 starts it with the lesson read);
 *   App Check   `content-firebaseappcheck.googleapis.com` and the two reCAPTCHA hosts (the script
 *               from www.google.com, the rest from www.gstatic.com). Only on the production hosts,
 *               the only ones that use App Check.
 *
 * A student's link (`/m/`, `/c/`, `/seat/`) opens only what its entry waits for: the functions host
 * for a code or a seat, and nothing for a lesson link. App Check and the server clock start after
 * the entry (lib/appCheck.ts, lib/classroom/classState.ts), and each early handshake costs a slow
 * phone about 5 kB in front of the bundle.
 *
 * Written as a small inline script rather than static tags, so that localhost (the emulators) and
 * preview hosts do not open connections to servers they never use. Seven origins at most; more
 * would compete with the entry bundle itself.
 */

const FUNCTIONS_REGION = 'me-west1';
const APP_CHECK_HOSTS: readonly string[] = [
	'https://content-firebaseappcheck.googleapis.com',
	'https://www.google.com',
	'https://www.gstatic.com',
];

function originOf(value: string | undefined): string | null {
	if (!value) return null;
	try {
		return new URL(value).origin;
	} catch {
		return null;
	}
}

export function preconnectScript(env: Record<string, string | undefined>): string | null {
	const project = env.VITE_FIREBASE_PROJECT_ID;
	const present = (origins: (string | null)[]): string[] =>
		origins.filter((origin): origin is string => origin !== null);
	const functions = present([
		project ? `https://${FUNCTIONS_REGION}-${project}.cloudfunctions.net` : null,
	]);
	const always = present([...functions, originOf(env.VITE_FIREBASE_DATABASE_URL)]);
	if (always.length === 0) return null;

	return (
		'(function(){var h=location.hostname;if(h==="localhost"||h==="127.0.0.1")return;' +
		`var p=location.pathname,o=${JSON.stringify(always)};` +
		'if(/^\\/m\\//.test(p))o=[];' +
		`else if(/^\\/(c|seat)\\//.test(p))o=${JSON.stringify(functions)};` +
		`else if(${JSON.stringify(PRODUCTION_HOSTS)}.indexOf(h)>-1)o=o.concat(${JSON.stringify(APP_CHECK_HOSTS)});` +
		'o.forEach(function(u){var l=document.createElement("link");l.rel="preconnect";l.href=u;' +
		'l.crossOrigin="";document.head.appendChild(l);});})();'
	);
}

export function preconnectHosts(): Plugin {
	let env: Record<string, string | undefined> = {};

	return {
		name: 'join-class-preconnect',
		configResolved(config) {
			env = config.env as Record<string, string | undefined>;
		},
		transformIndexHtml() {
			const script = preconnectScript(env);
			if (!script) return undefined;

			return [{ tag: 'script', children: script, injectTo: 'head-prepend' }];
		},
	};
}
