import m from 'mithril';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import { applyRemoval } from '@/lib/removal';
import { removalKey, type RemovalTarget } from '@/lib/removalTargets';
import { icon } from './ConsoleIcon';

/**
 * Archive and Restore (docs/ia/join-class-teacher-home.md 3, 6; the rules are
 * join-class-remove-lessons.md 2). The archive button sits on every plan card, game and lesson
 * row. It is undoable, so it asks nothing: the row turns into a done line with "החזרה" on the
 * same spot until the teacher leaves the screen. "החזרה" is both the undo and the restore.
 *
 * Stored as the removal flag (`removedAt`, `lessonRemovedAt`): the code keeps the server's names.
 */

const busy = new Set<string>();
const failed = new Map<string, boolean>();
/** Items archived on this screen: key -> name, shown as a done line. */
const doneHere = new Map<string, string>();
/**
 * Items restored on this screen whose snapshot may still say "archived": drawn as listed until
 * the snapshot catches up, so the row never blinks out between the call and the snapshot.
 */
const restoredHere = new Set<string>();
let announcement = '';

/** A screen opened: forget what was archived on the last one. */
export function resetArchiveState(): void {
	busy.clear();
	failed.clear();
	doneHere.clear();
	restoredHere.clear();
	announcement = '';
}

/** Says something polite through the screen's live region (a delete that finished). */
export function announceArchive(text: string): void {
	announcement = text;
}

/** True while the item was restored here and the snapshot may still say "archived". */
export function isRestoredHere(target: RemovalTarget): boolean {
	return restoredHere.has(removalKey(target));
}

/** True while the item is the done line of this screen. */
export function wasArchivedHere(target: RemovalTarget): boolean {
	return doneHere.has(removalKey(target));
}

/** Was the keyboard focus on this item's archive or restore button when it was pressed? */
function focusWasOn(key: string): boolean {
	const active = document.activeElement;

	return active instanceof HTMLElement && active.dataset.archiveKey === key;
}

/**
 * After the swap, focus the control that replaced the one she pressed. When the row itself left
 * the screen, the next thing to read is the page's heading: focus never falls to nowhere.
 */
function refocus(key: string, archived: boolean): void {
	m.redraw.sync();
	const action = archived ? 'restore' : 'archive';
	const next = [...document.querySelectorAll<HTMLElement>(`[data-action="${action}"]`)].find(
		(el) => el.dataset.archiveKey === key,
	);
	if (next) {
		next.focus();

		return;
	}
	const heading = document.querySelector<HTMLElement>('main h1');
	if (!heading) return;
	heading.tabIndex = -1;
	heading.focus();
}

async function run(
	target: RemovalTarget,
	name: string,
	archived: boolean,
	keepFocus = false,
): Promise<void> {
	const key = removalKey(target);
	if (busy.has(key)) return;
	// read before the button turns disabled, which drops the focus
	const hadFocus = keepFocus || focusWasOn(key);
	busy.add(key);
	failed.delete(key);
	m.redraw();
	try {
		await applyRemoval(target, archived);
		if (archived) {
			doneHere.set(key, name);
			restoredHere.delete(key);
		} else {
			doneHere.delete(key);
			restoredHere.add(key);
		}
		announcement = t(archived ? 'teacher.archive.done' : 'teacher.archive.restored', { name });
		busy.delete(key);
		if (hadFocus) refocus(key, archived);
	} catch (err) {
		captureException(err, {
			operation: archived ? 'archiveControl.archive' : 'archiveControl.restore',
			target: key,
		});
		failed.set(key, archived);
	} finally {
		busy.delete(key);
		m.redraw();
	}
}

/**
 * Archive from another control (a lesson row's actions, after its confirm). The pressed button
 * is gone with the row's actions, so focus always moves to the done line's "החזרה".
 */
export function archiveNow(target: RemovalTarget, name: string): Promise<void> {
	return run(target, name, true, true);
}

export function isArchiveBusy(target: RemovalTarget): boolean {
	return busy.has(removalKey(target));
}

/** The "could not archive / restore" line with "try again", or nothing. */
export function renderArchiveFailure(target: RemovalTarget, name: string): m.Children {
	return renderFailure(target, name);
}

function renderFailure(target: RemovalTarget, name: string): m.Children {
	const archived = failed.get(removalKey(target));
	if (archived === undefined) return null;
	const label = t(archived ? 'teacher.archive.action' : 'teacher.row.restore');

	return m('.teacher-home__error', { role: 'alert' }, [
		m('span', t('console.failed', { label })),
		m(
			'button.btn.btn--tertiary.btn--small',
			{ type: 'button', onclick: () => void run(target, name, archived) },
			t('console.retry'),
		),
	]);
}

/** "החזרה": on a done line, in the archive and on the archived strips. */
export function renderRestore(target: RemovalTarget, name: string): m.Children {
	const key = removalKey(target);

	return [
		m(
			'button.btn.btn--small.archive-control__restore',
			{
				type: 'button',
				'data-action': 'restore',
				'data-archive-key': key,
				disabled: busy.has(key),
				'aria-busy': busy.has(key) ? 'true' : undefined,
				'aria-label': t('teacher.row.for', { action: t('teacher.row.restore'), name }),
				onclick: () => void run(target, name, false),
			},
			t('teacher.row.restore'),
		),
		renderFailure(target, name),
	];
}

function archiveButton(target: RemovalTarget, name: string): m.Vnode {
	const key = removalKey(target);
	const label = t('teacher.archive.action');

	return m(
		'button.archive-control__button',
		{
			type: 'button',
			'data-action': 'archive',
			'data-archive-key': key,
			'data-tip': label,
			disabled: busy.has(key),
			'aria-busy': busy.has(key) ? 'true' : undefined,
			'aria-label': t('teacher.row.for', { action: label, name }),
			onclick: () => void run(target, name, true),
		},
		icon('archive'),
	);
}

/** The archive button, or the done line (with "החזרה") once the item was archived on this screen. */
export function renderArchive(target: RemovalTarget, name: string): m.Children {
	const key = removalKey(target);
	if (doneHere.has(key)) {
		return m('.archive-control__done', { 'data-archived': key }, [
			m('span.archive-control__done-text', { dir: 'auto' }, t('teacher.archive.done', { name })),
			renderRestore(target, name),
		]);
	}

	return [archiveButton(target, name), renderFailure(target, name)];
}

/** The strip of an archived plan or game screen: what it is, and "החזרה". */
export function renderArchivedStrip(textKey: string, target: RemovalTarget, name: string): m.Vnode {
	return m(
		'.archive-control__strip',
		{ role: 'status', 'data-archived-strip': removalKey(target) },
		[
			icon('archive'),
			m('span.archive-control__strip-text', t(textKey)),
			renderRestore(target, name),
		],
	);
}

/** One polite live region for the last archive or restore of the screen. */
export function renderArchiveAnnouncer(): m.Vnode {
	return m('.visually-hidden', { role: 'status', 'aria-live': 'polite' }, announcement);
}

/**
 * The library as the lists should draw it: what was archived on this screen still counts as on
 * the lists, so its row stays in place as the done line with "החזרה" (the undo) until the
 * teacher leaves. The archive section reads the real library.
 */
export function withArchivedHere<
	P extends { planId: string; removedAt?: number },
	L extends { id: string; removedAt?: number },
>(plans: readonly P[], lessons: readonly L[]): { plans: P[]; lessons: L[] } {
	const unflag = <T extends { removedAt?: number }>(item: T): T => {
		const copy = { ...item };
		delete copy.removedAt;

		return copy;
	};

	const shownAsListed = (key: string, item: { removedAt?: number }): boolean => {
		if (doneHere.has(key)) return true;
		if (!restoredHere.has(key)) return false;
		// the snapshot caught up with the restore: nothing to hold any more
		if (!item.removedAt) restoredHere.delete(key);

		return true;
	};

	return {
		plans: plans.map((p) =>
			shownAsListed(removalKey({ kind: 'plan', planId: p.planId }), p) ? unflag(p) : p,
		),
		lessons: lessons.map((l) =>
			shownAsListed(removalKey({ kind: 'lesson', mainId: l.id }), l) ? unflag(l) : l,
		),
	};
}
