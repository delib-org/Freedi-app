import m from 'mithril';
import type { ClassPlan } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { planPathOf } from '@/lib/lessonLinks';
import { canDeleteForGood, lessonsLeftOf } from '@/lib/permanentDelete';
import { removalKey, type RemovalTarget } from '@/lib/removalTargets';
import { getUserState } from '@/lib/user';
import { coverOf, isCoverBusy, paintCover, removeCover, renderCoverStatus } from './CoverControl';
import { archiveNow, isArchiveBusy, renderArchiveFailure } from './ArchiveControl';
import { confirmDelete, isDeleteBusy, renderDeleteFailure } from './DeleteControl';
import { renderFoldedMenu, type MenuItem } from './foldedMenu';
import { startRename } from './planRename';

/**
 * What can be done to a plan besides editing it: rename, one more activity, archive, delete for
 * good. Behind one "more" button, on its card and in its editor. The screen that draws it also
 * draws `ConfirmDialog` and the archive announcer.
 */

export interface PlanMenuOptions {
	/** The plan may get another activity (today's game only). */
	addsActivity: boolean;
	/** The plan's card shows a cover: the menu offers the AI picture (not in the editor). */
	cover?: boolean;
	/** Every game the teacher has, archived ones too: the delete dialog says how many go. */
	entries: readonly ClassLessonEntry[];
}

function coverItemsOf(plan: ClassPlan, name: string, disabled: boolean): MenuItem[] {
	const busy = isCoverBusy(plan.planId);
	const base = { icon: 'sparkles', name, disabled: disabled || busy } as const;
	if (!coverOf(plan)?.url) {
		return [
			{
				...base,
				action: 'cover-paint',
				label: t('classPlan.cover.paint'),
				busy,
				onpick: () => void paintCover(plan),
			},
		];
	}

	return [
		{
			...base,
			action: 'cover-paint',
			label: t('classPlan.cover.repaint'),
			busy,
			onpick: () => void paintCover(plan),
		},
		{
			...base,
			icon: 'imageOff',
			action: 'cover-remove',
			label: t('classPlan.cover.remove'),
			onpick: () => void removeCover(plan),
		},
	];
}

function itemsOf(plan: ClassPlan, { addsActivity, cover, entries }: PlanMenuOptions): MenuItem[] {
	const target: RemovalTarget = { kind: 'plan', planId: plan.planId };
	const name = plan.title;
	const disabled = isArchiveBusy(target) || isDeleteBusy(target);
	const items: MenuItem[] = [
		{
			action: 'rename',
			icon: 'pencil',
			label: t('classPlan.rename'),
			name,
			disabled,
			onpick: () => startRename(plan),
		},
	];
	if (cover) items.push(...coverItemsOf(plan, name, disabled));
	if (addsActivity) {
		items.push({
			action: 'new-game',
			icon: 'plus',
			label: t('game.new'),
			name,
			disabled,
			onpick: () => m.route.set(`${planPathOf(plan.planId)}?new=1`),
		});
	}
	items.push({
		action: 'archive',
		icon: 'archive',
		label: t('teacher.archive.action'),
		name,
		disabled,
		archiveKey: removalKey(target),
		onpick: () => void archiveNow(target, name),
	});
	if (canDeleteForGood(target, entries, getUserState().user?.uid)) {
		items.push({
			action: 'delete',
			icon: 'trash',
			label: t('teacher.delete.action'),
			name,
			disabled,
			busy: isDeleteBusy(target),
			onpick: () => confirmDelete(target, name, { lessons: lessonsLeftOf(target, entries) }),
		});
	}

	return items;
}

export function renderPlanMenu(plan: ClassPlan, options: PlanMenuOptions): m.Children {
	return m('.folded-actions', renderFoldedMenu(plan.planId, plan.title, itemsOf(plan, options)));
}

export function renderPlanMenuFailure(plan: ClassPlan): m.Children {
	const { planId, title } = plan;
	const target: RemovalTarget = { kind: 'plan', planId };

	return [
		renderArchiveFailure(target, title),
		renderDeleteFailure(target, title),
		renderCoverStatus(plan),
	];
}
