import type { ClassGameSnapshot } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { fitOf, totalSecondsOf } from '@/lib/classroom/needsPlanTime';

/** "נכנס בדיוק לשיעור": whether the game fits a lesson. Too long is said in words, never a gap. */
export function fitText(snapshot: ClassGameSnapshot): string {
	const fit = fitOf(totalSecondsOf(snapshot));
	if (fit.kind === 'fits') return t('plan.steps.fits');

	const key = `plan.steps.${fit.kind}`;

	return fit.minutes === 1 ? t(`${key}_one`) : t(key, { n: fit.minutes });
}
