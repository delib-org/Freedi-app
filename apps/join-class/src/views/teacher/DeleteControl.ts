import m from 'mithril';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import { deleteForGood, deleteRefusalOf, type DeleteRefusal } from '@/lib/permanentDelete';
import { removalKey, type RemovalTarget } from '@/lib/removalTargets';
import { askConfirm } from './ConfirmDialog';
import { announceRemoval } from './RemoveControl';

/**
 * "Delete permanently" on a row of "הוסרו" (docs/ia/join-class-remove-lessons.md 11). It is the
 * one control that cannot be undone, so it always asks first: a dialog that names the item, says
 * exactly what goes and that it cannot be undone, with Cancel as the safe default. A plan or
 * game that still has lessons is not offered: the row says how many lessons come first.
 * Busy, a failure with "try again" and a polite announcement follow Remove and Restore.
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

async function run(target: RemovalTarget, name: string): Promise<void> {
	const key = removalKey(target);
	if (busy.has(key)) return;
	busy.add(key);
	failed.delete(key);
	m.redraw();
	try {
		await deleteForGood(target);
		deleted.add(key);
		announceRemoval(t('teacher.delete.done', { name }));
	} catch (err) {
		const refusal = deleteRefusalOf(err);
		if (!refusal) captureException(err, { operation: 'deleteControl.delete', target: key });
		failed.set(key, refusal ?? 'retry');
	} finally {
		busy.delete(key);
		m.redraw();
	}
}

function confirmDelete(target: RemovalTarget, name: string): void {
	askConfirm({
		title: t('teacher.delete.title', { name }),
		body: t(`teacher.delete.body_${target.kind}`),
		aside: () => m('p.confirm-dialog__warning', t('teacher.delete.irreversible')),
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
	denied: 'teacher.delete.refused_denied',
};

function renderFailure(target: RemovalTarget, name: string): m.Children {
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

/**
 * The delete button of one removed row. `lessonsLeft` is what the client knows still belongs to
 * a plan or game: above zero, the button waits and the row says why.
 */
export function renderDelete(target: RemovalTarget, name: string, lessonsLeft: number): m.Children {
	const key = removalKey(target);
	const isBusy = busy.has(key);
	const blocked = lessonsLeft > 0;
	const hintId = `delete-blocked-${key}`;

	return [
		m(
			'button.btn.btn--danger-outline.btn--small.remove-control__delete',
			{
				type: 'button',
				'data-action': 'delete',
				disabled: isBusy || blocked,
				'aria-busy': isBusy ? 'true' : undefined,
				'aria-describedby': blocked ? hintId : undefined,
				'aria-label': t('teacher.row.for', { action: t('teacher.delete.action'), name }),
				onclick: () => confirmDelete(target, name),
			},
			isBusy ? t('teacher.delete.busy') : t('teacher.delete.action'),
		),
		blocked
			? m('p.teacher-home__hint', { id: hintId }, t('teacher.delete.blocked', { n: lessonsLeft }))
			: null,
		renderFailure(target, name),
	];
}
