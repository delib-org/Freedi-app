import type { ClassProposalLimit, LessonLook } from '@freedi/shared-types';
import { getAvailableLanguages, t } from '@/lib/i18n';

/**
 * The one-line summary shown on a closed "more options" group, so the teacher
 * sees the current values without opening it (docs/ia/join-class-lesson-settings.md 4).
 * Pure: the words come from t(), nothing is read from the screen.
 */

/** Longest side question shown in a summary before it is cut with an ellipsis. */
export const SUMMARY_QUESTION_MAX = 40;

const ELLIPSIS = '…';
const SUMMARY_SEPARATOR = ' · ';

/** "2 minutes per speaker · one turn · one proposal". */
export function talkSummary(seconds: number, turns: number, limit: ClassProposalLimit): string {
	return t('plan.talk.summary', {
		time: t(`plan.speak_time_${seconds}`),
		turns: turns === 1 ? t('plan.turns_summary_one') : t('plan.turns_summary_other', { n: turns }),
		limit: limit === 'unlimited' ? t('plan.limit_summary_unlimited') : t('plan.limit_summary_one'),
	});
}

/** The side question as typed, cut short; the usual question when it is empty. */
export function sidesSummary(question: string): string {
	const text = question.trim();
	if (text === '') return t('plan.sides.question_default');

	return text.length > SUMMARY_QUESTION_MAX
		? `${text.slice(0, SUMMARY_QUESTION_MAX).trimEnd()}${ELLIPSIS}`
		: text;
}

/** "Each student chooses · Colourful": the locked language (or none) and the look. */
export function lookSummary(languageCode: string, look: LessonLook): string {
	const language =
		languageCode === ''
			? t('plan.details.language.device')
			: (getAvailableLanguages().find((l) => l.code === languageCode)?.name ?? languageCode);

	return [language, t(`console.look.${look}`)].join(SUMMARY_SEPARATOR);
}
