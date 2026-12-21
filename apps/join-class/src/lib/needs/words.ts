import { loadWordLayer } from '../i18n';
import type { WordLoaders } from '../i18n';

/** The needs game's own words, in chunks a classic game never downloads. Specifiers stay literal (lib/i18n.ts). */
const needsLoaders: WordLoaders = {
	en: () => import('@/lib/locales/needs/en'),
	ar: () => import('@/lib/locales/needs/ar'),
	de: () => import('@/lib/locales/needs/de'),
	es: () => import('@/lib/locales/needs/es'),
	fa: () => import('@/lib/locales/needs/fa'),
	he: () => import('@/lib/locales/needs/he'),
	nl: () => import('@/lib/locales/needs/nl'),
};

export function loadNeedsWords(): Promise<void> {
	return loadWordLayer(needsLoaders);
}
