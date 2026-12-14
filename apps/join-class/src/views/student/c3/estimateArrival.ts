import m from 'mithril';
import { t } from '@/lib/i18n';
import { estimateArrived } from '@/lib/classroom/impactEstimateStore';

/**
 * What a screen's polite live region holds: its own status, and beside it the one
 * sentence that says the author's estimate arrived (IA 14). Two spans, so a
 * change of one is read without the other being read again. The sentence is there
 * for a few seconds only (impactEstimateStore), so a second estimate, after an
 * edit, is announced again; a redraw or a return never repeats it.
 */
export function liveRegionChildren(status: string): m.Children {
	return [
		m('span', status),
		m(
			'span',
			{ 'data-testid': 'estimate-arrived' },
			estimateArrived() ? t('estimate.arrived') : '',
		),
	];
}
