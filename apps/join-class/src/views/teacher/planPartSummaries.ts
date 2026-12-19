import type { ClassProposalLimit, LessonLook } from '@freedi/shared-types';
import { getAvailableLanguages, t } from '@/lib/i18n';

/**
 * The one-line summary shown on a closed "more options" group, so the teacher
 * sees the current values without opening it (docs/ia/join-class-lesson-settings.md 4).
 * Pure: the words come from t(), nothing is read from the screen.
 */

const SUMMARY_SEPARATOR = ' · ';

/** "2 minutes per speaker · one turn · one proposal". */
export function talkSummary(seconds: number, turns: number, limit: ClassProposalLimit): string {
	return t('plan.talk.summary', {
		time: t(`plan.speak_time_${seconds}`),
		turns: turns === 1 ? t('plan.turns_summary_one') : t('plan.turns_summary_other', { n: turns }),
		limit: limit === 'unlimited' ? t('plan.limit_summary_unlimited') : t('plan.limit_summary_one'),
	});
}

/** "Each student chooses · Colourful": the locked language (or none) and the look. */
export function lookSummary(languageCode: string, look: LessonLook): string {
	const language =
		languageCode === ''
			? t('plan.details.language.device')
			: (getAvailableLanguages().find((l) => l.code === languageCode)?.name ?? languageCode);

	return [language, t(`console.look.${look}`)].join(SUMMARY_SEPARATOR);
}
