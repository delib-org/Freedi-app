/**
 * Teacher sign-up links went out as plain paths (`/teach/request?school=<id>`,
 * `/teach`), but this app routes by hash, so they opened the home screen. This
 * turns such an address into the hash route it meant; null for any other path.
 */
const PLAIN_PATHS: ReadonlySet<string> = new Set(['/teach', '/teach/request']);

export function hashAddressOf(pathname: string, search: string, hash: string): string | null {
	const path = pathname.replace(/\/+$/, '');
	if (hash || !PLAIN_PATHS.has(path)) return null;

	return `/#!${path}${search}`;
}
