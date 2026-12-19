import m from 'mithril';
import type { PlanRow } from '@/lib/planTree';
import { planRemovableOf, planTargetOf } from './planRemoval';
import { renderArchive } from './ArchiveControl';
import { renderPlanDeleteButton } from './DeleteControl';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { canDeleteForGood, lessonsLeftOf } from '@/lib/permanentDelete';
import { lessonRemovable, type RemovalTarget } from '@/lib/removalTargets';
import { getUserState } from '@/lib/user';

/**
 * "Delete permanently" of a plan (or of the old lesson that stands for one), for who may do it.
 * `entries`: every lesson the teacher has, archived ones too, so the dialog can say how many go.
 */
export function renderPlanDelete(
	target: RemovalTarget,
	name: string,
	entries: readonly ClassLessonEntry[],
): m.Children {
	if (!canDeleteForGood(target, entries, getUserState().user?.uid)) return null;
	const own = target.kind === 'lesson' ? entries.find((e) => e.id === target.mainId) : undefined;

	return renderPlanDeleteButton(target, name, {
		lessons: lessonsLeftOf(target, entries),
		running: own !== undefined && !lessonRemovable(own),
	});
}

/**
 * The archive and delete buttons of a plan card on the home: the same control the plan's own screen has.
 * A plan with a doc can always go; an old lesson that stands for a plan only while it has ended
 * or not started (otherwise the button waits and says why).
 */
export function renderPlanArchive(
	row: PlanRow,
	entries: readonly ClassLessonEntry[] = row.lessons,
): m.Children {
	const target = planTargetOf(row.doc, row, row.planId);
	if (!target) return null;

	return m('.teacher-home__card-tools', [
		renderArchive(target, row.title, { allowed: planRemovableOf(row.doc, row, row.planId) }),
		renderPlanDelete(target, row.title, entries),
	]);
}
