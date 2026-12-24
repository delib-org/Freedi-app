/**
 * Where MC lets the browser offer "Install app".
 *
 * Survey takers come for one survey and should not be asked to install
 * anything; only the people who run surveys, on the admin pages, are.
 */
const INSTALL_ALLOWED_PREFIX = '/admin';

/**
 * Whether the browser's own install prompt may show on this page.
 *
 * @param pathname - The page's path, e.g. `/s/abc` or `/admin/surveys`
 */
export function allowsInstallPrompt(pathname: string): boolean {
  return pathname === INSTALL_ALLOWED_PREFIX || pathname.startsWith(`${INSTALL_ALLOWED_PREFIX}/`);
}
