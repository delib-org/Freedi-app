/**
 * Where an address from before the area was named "Schools" lives now.
 *
 *   /admin/agora                     → /admin/schools
 *   /admin/agora/schools/:schoolId   → /admin/schools/:schoolId
 *   /agora/requests/:requestId       → /schools/requests/:requestId
 *   …/students/:memberId             → the list; student pages are gone
 *
 * Emails already sent and the Agora app's menu still use the old addresses.
 */
export function legacyAgoraPath(pathname: string): string {
	const admin = pathname.startsWith('/admin/');
	const base = admin ? '/admin/schools' : '/schools';
	const rest = pathname
		.replace(/^(\/admin)?\/agora/, '')
		.replace(/^\/schools(?=\/|$)/, '')
		.replace(/\/+$/, '');

	return rest.startsWith('/students') ? base : `${base}${rest}`;
}
