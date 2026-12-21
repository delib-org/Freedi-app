import m from 'mithril';
import type { ClassPlan } from '@freedi/shared-types';
import type { Unsubscribe } from '@/lib/firebase';
import { t } from '@/lib/i18n';
import { planPathOf } from '@/lib/lessonLinks';
import { buildPlanRows } from '@/lib/planTree';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { getUserState } from '@/lib/user';
import { renderArchivedStrip } from './ArchiveControl';
import type { BackTarget } from './consoleBack';
import { wasDeleted } from './DeleteControl';
import { countOfPlan, refreshCounts } from './planGamesCache';
import { renderPlanMenu, renderPlanMenuFailure } from './PlanMenu';
import { isRenaming, renderRenameForm } from './planRename';
import { PLANNING_PATH } from './TeacherDoors';

/**
 * The plan an editor stands in: its name with what can be done to it (rename, one more activity,
 * archive, delete), whether it is in the archive, and where "back" goes. A plan is its editor
 * (planning IA 5), so all of this is at the editor's top.
 */

const NOTHING: TeacherLibrary = { plans: [], lessons: [], ready: false };

let planId = '';
let library = NOTHING;
let stop: Unsubscribe | null = null;

export function closeEditorPlan(): void {
	stop?.();
	stop = null;
	library = NOTHING;
}

export function openEditorPlan(id: string): void {
	closeEditorPlan();
	planId = id;
	const uid = getUserState().user?.uid;
	if (!uid) return;
	stop = watchLibrary(uid, (next) => {
		library = next;
		refreshCounts(buildPlanRows([], next.plans).filter((row) => row.planId === planId));
		m.redraw();
	});
}

/** The plan as the teacher's list has it; null until it is read, and on a lesson's own questions. */
export function editorPlan(): ClassPlan | null {
	return library.plans.find((plan) => plan.planId === planId) ?? null;
}

export const isPlanArchived = (): boolean => typeof editorPlan()?.removedAt === 'number';

export const wasPlanDeleted = (): boolean => wasDeleted({ kind: 'plan', planId });

const hasSeveralActivities = (): boolean => (countOfPlan(planId) ?? 0) > 1;

/** One level up: the plan's activities when it has several, else "תכנון משחק". */
export function editorBack(): BackTarget {
	const plan = editorPlan();
	if (plan && hasSeveralActivities()) return { href: planPathOf(planId), label: plan.title };

	return { href: PLANNING_PATH, label: t('teacher.nav.planning') };
}

export function renderPlanArchivedStrip(): m.Children {
	const plan = editorPlan();
	if (!plan || !isPlanArchived()) return null;

	return renderArchivedStrip('classPlan.archived', { kind: 'plan', planId }, plan.title);
}

/** The plan's name (`title`, drawn by the editor) and "more" beside it; or the rename field in its place. */
export function renderPlanName(title: m.Children, options: { addsActivity: boolean }): m.Children {
	const plan = editorPlan();
	if (!plan) return title;

	return [
		m('.editor-plan', [
			isRenaming(planId) ? renderRenameForm(plan) : m('.editor-plan__title', title),
			isPlanArchived() ? null : renderPlanMenu(plan, { ...options, entries: library.lessons }),
		]),
		renderPlanMenuFailure(plan),
	];
}
