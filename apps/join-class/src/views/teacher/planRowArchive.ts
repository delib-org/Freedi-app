import m from 'mithril';
import type { PlanRow } from '@/lib/planTree';
import { planRemovableOf, planTargetOf } from './planRemoval';
import { renderArchive } from './ArchiveControl';

/**
 * The archive button of a plan card on the home: the same control the plan's own screen has.
 * A plan with a doc can always go; an old lesson that stands for a plan only while it has ended
 * or not started (otherwise the button waits and says why).
 */
export function renderPlanArchive(row: PlanRow): m.Children {
	const target = planTargetOf(row.doc, row, row.planId);
	if (!target) return null;

	return m(
		'.teacher-home__card-tools',
		renderArchive(target, row.title, { allowed: planRemovableOf(row.doc, row, row.planId) }),
	);
}
