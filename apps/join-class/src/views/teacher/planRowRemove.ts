import m from 'mithril';
import type { PlanRow } from '@/lib/planTree';
import { planRemovableOf, planTargetOf } from './planRemoval';
import { renderRemove } from './RemoveControl';

/**
 * "הסרה" on a plan row of the home list (Trello c48VeDmc), the same control the plan's own screen
 * has. A plan with a doc can always go; an old lesson that stands for a plan only while it has
 * ended or not started. Remove and Restore behave, read and finish exactly as they do elsewhere.
 */
export function renderPlanRemove(row: PlanRow): m.Children {
	const target = planTargetOf(row.doc, row, row.planId);
	if (!target || !planRemovableOf(row.doc, row, row.planId)) return null;

	return m('.teacher-home__row-actions', renderRemove(target, row.title));
}
