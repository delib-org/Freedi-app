import m from 'mithril';
import { getLang, onLangChange } from '@/lib/i18n';
import type { FeedbackProblem } from './feedbackDraft';

/**
 * The words of the feedback tab, in chunks of their own: the tab arrives after
 * the page is idle, and the student's first download is at its size limit. The
 * type makes a missing translation a compile error.
 */
export interface FeedbackWords {
	tab: string;
	tabDraft: string;
	to: string;
	messageLabel: string;
	messagePlaceholder: string;
	attached: string;
	attachedTeacher: string;
	contactLegend: string;
	email: string;
	phone: string;
	firstName: string;
	phoneHint: string;
	send: string;
	sending: string;
	close: string;
	sentTitle: string;
	sentContact: string;
	sentAgain: string;
	problems: Record<FeedbackProblem, string>;
}

const FALLBACK_LANG = 'en';

/** Literal specifiers: Vite cannot see a computed one. */
const loaders: Record<string, () => Promise<{ default: FeedbackWords }>> = {
	ar: () => import('@/lib/locales/feedback/feedback-ar'),
	de: () => import('@/lib/locales/feedback/feedback-de'),
	en: () => import('@/lib/locales/feedback/feedback-en'),
	es: () => import('@/lib/locales/feedback/feedback-es'),
	fa: () => import('@/lib/locales/feedback/feedback-fa'),
	he: () => import('@/lib/locales/feedback/feedback-he'),
	nl: () => import('@/lib/locales/feedback/feedback-nl'),
};

let current: FeedbackWords | null = null;

async function load(lang: string): Promise<void> {
	const words = (await (loaders[lang] ?? loaders[FALLBACK_LANG])()).default;
	// The language may have moved on while this one was on its way.
	if (lang === getLang()) current = words;
}

/** Null until the first language has arrived; the tab is not drawn before that. */
export function feedbackWords(): FeedbackWords | null {
	return current;
}

/** Load the active language now, and every language the user switches to. */
export async function startFeedbackWords(): Promise<void> {
	onLangChange(() => {
		load(getLang())
			.then(() => m.redraw())
			.catch(() => {
				// Offline: the words already on screen stay.
			});
	});
	await load(getLang());
}
