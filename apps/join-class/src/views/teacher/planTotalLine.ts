import m from 'mithril';
import type { ClassGameSnapshot } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { fitOf, minutesText, totalSecondsOf } from '@/lib/classroom/needsPlanTime';

/**
 * "סך הכול: 38.5 דקות" and the fit line under it (planning IA 7.1). Over the range is a
 * warning in words, never a gap: the plan still starts. Shown in the steps part and in the bar,
 * so it stays in view while a row is edited.
 */

export function totalText(snapshot: ClassGameSnapshot): string {
	return t('plan.steps.total', {
		time: t('plan.steps.minutes', { n: minutesText(totalSecondsOf(snapshot)) }),
	});
}

export function fitText(snapshot: ClassGameSnapshot): string {
	const fit = fitOf(totalSecondsOf(snapshot));
	if (fit.kind === 'fits') return t('plan.steps.fits');

	const key = `plan.steps.${fit.kind}`;

	return fit.minutes === 1 ? t(`${key}_one`) : t(key, { n: fit.minutes });
}

export function renderTotalLine(snapshot: ClassGameSnapshot, className = ''): m.Vnode {
	const fit = fitOf(totalSecondsOf(snapshot));
	// Two of these are on the screen; the one that is always in view speaks.
	const spoken = className === 'plan-total--bar' ? { role: 'status', 'aria-live': 'polite' } : {};

	return m(
		`p.plan-total${className ? `.${className}` : ''}`,
		{ ...spoken, 'data-testid': 'plan-total' },
		[
			m('strong.plan-total__time', totalText(snapshot)),
			m(`span.plan-total__fit.plan-total__fit--${fit.kind}`, fitText(snapshot)),
		],
	);
}
