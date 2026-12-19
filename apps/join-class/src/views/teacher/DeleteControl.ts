import m from 'mithril';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import { deleteForGood, deleteRefusalOf, type DeleteRefusal } from '@/lib/permanentDelete';
import { removalKey, type RemovalTarget } from '@/lib/removalTargets';
import { askConfirm } from './ConfirmDialog';
import { announceArchive } from './ArchiveControl';
import { icon } from './ConsoleIcon';

/**
 * "Delete permanently" (docs/ia/join-class-remove-lessons.md 11, 12): on a lesson's actions, on a
 * plan's card and screen, and on every row of the archive. It is the one control that cannot be undone, so it always asks first: a dialog that names the item, says
 * exactly what goes and that it cannot be undone, with Cancel as the safe default. A plan takes
 * its lessons with it, and the dialog says how many. A game that still has lessons is not
 * offered: the row says how many lessons come first.
 * Busy, a failure with "try again" and a polite announcement follow Archive and Restore.
 */

const busy = new Set<string>();
/** What went wrong per item: a refusal the server meant, or 'retry' for any other failure. */
const failed = new Map<string, DeleteRefusal | 'retry'>();
const deleted = new Set<string>();

/** A screen opened: forget the last one's state. */
export function resetDeleteState(): void {
	busy.clear();
	failed.clear();
	deleted.clear();
}

/** True once the item was deleted on this screen (its row leaves the list at once). */
export function wasDeleted(target: RemovalTarget): boolean {
	return deleted.has(removalKey(target));
}

/** True while the item is being deleted from this screen. */
export function isDeleteBusy(target: RemovalTarget): boolean {
	return busy.has(removalKey(target));
}

/** The lists without what was deleted on this screen, until the snapshot says so itself. */
export function withoutDeleted<
	P extends { planId: string },
	L extends { id: string; link: { planId: string } },
>(plans: readonly P[], lessons: readonly L[]): { plans: P[]; lessons: L[] } {
	const planGone = (planId: string): boolean => wasDeleted({ kind: 'plan', planId });

	return {
		plans: plans.filter((p) => !planGone(p.planId)),
		lessons: lessons.filter(
			(l) => !planGone(l.link.planId) && !wasDeleted({ kind: 'lesson', mainId: l.id }),
		),
	};
}

/** The pressed row is gone: focus goes to the page's heading unless it already has a place. */
function rescueFocus(): void {
	m.redraw.sync();
	const active = document.activeElement;
	if (active instanceof HTMLElement && active !== document.body && active.isConnected) return;
	const heading = document.querySelector<HTMLElement>('main h1');
	if (!heading) return;
	heading.tabIndex = -1;
	heading.focus();
}

async function run(target: RemovalTarget, name: string): Promise<void> {
	const key = removalKey(target);
	if (busy.has(key)) return;
	busy.add(key);
	failed.delete(key);
	m.redraw();
	try {
		await deleteForGood(target);
		deleted.add(key);
		announceArchive(t('teacher.delete.done', { name }));
		rescueFocus();
	} catch (err) {
		const refusal = deleteRefusalOf(err);
		if (!refusal) captureException(err, { operation: 'deleteControl.delete', target: key });
		failed.set(key, refusal ?? 'retry');
	} finally {
		busy.delete(key);
		m.redraw();
	}
}

export interface DeleteOptions {
	/** A plan: how many lessons go with it. */
	lessons?: number;
	/** A lesson that is not over: the dialog says so. */
	running?: boolean;
}

export function confirmDelete(
	target: RemovalTarget,
	name: string,
	options: DeleteOptions = {},
): void {
	const { lessons = 0, running = false } = options;
	askConfirm({
		title: t('teacher.delete.title', { name }),
		body: t(`teacher.delete.body_${target.kind}`),
		aside: () => [
			running ? m('p', t('teacher.delete.running')) : null,
			target.kind === 'plan' && lessons > 0
				? m('p', t('teacher.delete.plan_lessons', { n: lessons }))
				: null,
			m('p.confirm-dialog__warning', t('teacher.delete.irreversible')),
		],
		yesLabel: t('teacher.delete.action'),
		destructive: true,
		run: () => void run(target, name),
	});
}

const REFUSAL_KEYS: Record<DeleteRefusal, string> = {
	'has-lessons': 'teacher.delete.refused_has_lessons',
	'lesson-running': 'teacher.delete.refused_running',
	'not-removed': 'teacher.delete.refused_not_removed',
	'not-deletable': 'teacher.delete.refused_old',
	'others-lessons': 'teacher.delete.refused_others',
	denied: 'teacher.delete.refused_denied',
};

/** Why the delete did not happen, with "try again" when trying again can help. */
export function renderDeleteFailure(target: RemovalTarget, name: string): m.Children {
	const failure = failed.get(removalKey(target));
	if (failure === undefined) return null;
	if (failure !== 'retry') {
		return m('.teacher-home__error', { role: 'alert' }, m('span', t(REFUSAL_KEYS[failure])));
	}

	return m('.teacher-home__error', { role: 'alert' }, [
		m('span', t('console.failed', { label: t('teacher.delete.action') })),
		m(
			'button.btn.btn--tertiary.btn--small',
			{ type: 'button', onclick: () => void run(target, name) },
			t('console.retry'),
		),
	]);
}

/** The delete button of a plan, beside its archive button: an icon with a popup name. */
export function renderPlanDeleteButton(
	target: RemovalTarget,
	name: string,
	options: DeleteOptions,
): m.Children {
	const label = t('teacher.delete.action');
	const isBusy = isDeleteBusy(target);

	return [
		m(
			'button.archive-control__button.archive-control__button--danger',
			{
				type: 'button',
				'data-action': 'delete-for-good',
				'data-tip': label,
				disabled: isBusy,
				'aria-busy': isBusy ? 'true' : undefined,
				'aria-label': t('teacher.row.for', { action: label, name }),
				onclick: () => confirmDelete(target, name, options),
			},
			icon('trash'),
		),
		renderDeleteFailure(target, name),
	];
}

/**
 * The delete button of one archived row. `lessonsLeft` is what the client knows still belongs to
 * a plan or game: a plan takes them with it, a game waits and the row says why.
 */
export function renderDelete(target: RemovalTarget, name: string, lessonsLeft: number): m.Children {
	const key = removalKey(target);
	const isBusy = busy.has(key);
	const blocked = target.kind === 'game' && lessonsLeft > 0;
	const hintId = `delete-blocked-${key}`;

	return [
		m(
			'button.btn.btn--small.archive-control__delete',
			{
				type: 'button',
				'data-action': 'delete-for-good',
				disabled: isBusy || blocked,
				'aria-busy': isBusy ? 'true' : undefined,
				'aria-describedby': blocked ? hintId : undefined,
				'aria-label': t('teacher.row.for', { action: t('teacher.delete.action'), name }),
				onclick: () => confirmDelete(target, name, { lessons: lessonsLeft }),
			},
			isBusy ? t('teacher.delete.busy') : t('teacher.delete.action'),
		),
		blocked
			? m('p.teacher-home__hint', { id: hintId }, t('teacher.delete.blocked', { n: lessonsLeft }))
			: null,
		renderDeleteFailure(target, name),
	];
}
