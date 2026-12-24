import { describe, expect, it, vi } from 'vitest';

// i18n loads its dictionaries lazily in the browser; here the English one stands in.
vi.mock('@/lib/i18n', async () => {
	const en: Record<string, string> = {
		...(await import('@/lib/locales/en')).default,
		...(await import('@/lib/locales/teacher/teacher-en')).default,
	};
	const t = (key: string, params?: Record<string, string | number>): string =>
		Object.entries(params ?? {}).reduce(
			(text, [k, v]) => text.replace(`{{${k}}}`, String(v)),
			en[key] ?? key,
		);

	return {
		t,
		getAvailableLanguages: () => [
			{ code: 'he', name: 'עברית' },
			{ code: 'en', name: 'English' },
		],
	};
});

import { t } from '@/lib/i18n';
import { lookSummary, talkSummary } from '../planPartSummaries';

/** The one-line summary on each closed "more options" group (IA 4). */
describe('talkSummary', () => {
	it('names the speaking time, the turns and the proposal limit', () => {
		expect(talkSummary(120, 1, 'one')).toBe('2 min per speaker · one turn · one proposal');
		expect(talkSummary(120, 1, 'one')).toBe(
			t('plan.talk.summary', {
				time: t('plan.speak_time_120'),
				turns: t('plan.turns_summary_one'),
				limit: t('plan.limit_summary_one'),
			}),
		);
	});

	it('counts several turns and an unlimited proposal limit', () => {
		const text = talkSummary(60, 3, 'unlimited');

		expect(text).toContain(t('plan.speak_time_60'));
		expect(text).toContain(t('plan.turns_summary_other', { n: 3 }));
		expect(text).toContain(t('plan.limit_summary_unlimited'));
	});
});

describe('lookSummary', () => {
	it('shows "each student chooses" and the game look by default', () => {
		expect(lookSummary('', 'game')).toBe(
			`${t('plan.details.language.device')} · ${t('console.look.game')}`,
		);
	});

	it('shows a locked language by its name, and the solid look', () => {
		const text = lookSummary('en', 'solid');

		expect(text).toContain('English');
		expect(text).toContain(t('console.look.solid'));
		expect(text).not.toContain(t('plan.details.language.device'));
	});

	it('falls back to the code for a language it does not know', () => {
		expect(lookSummary('xx', 'game')).toContain('xx');
	});
});
