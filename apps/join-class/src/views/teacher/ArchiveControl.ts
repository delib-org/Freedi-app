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
/** Rows whose "why can't I archive this?" line is open (a tap on the waiting button). */
const reasonShown = new Set<string>();
let announcement = '';

/** A screen opened: forget what was archived on the last one. */
export function resetArchiveState(): void {
	busy.clear();
	failed.clear();
	doneHere.clear();
	reasonShown.clear();
	announcement = '';
}

/** Says something polite through the screen's live region (a delete that finished). */
export function announceArchive(text: string): void {
	announcement = text;
}

/** True while the item is the done line of this screen. */
export function wasArchivedHere(target: RemovalTarget): boolean {
	return doneHere.has(removalKey(target));
}

async function run(target: RemovalTarget, name: string, archived: boolean): Promise<void> {
	const key = removalKey(target);
	if (busy.has(key)) return;
	busy.add(key);
	failed.delete(key);
	m.redraw();
	try {
		await applyRemoval(target, archived);
		if (archived) doneHere.set(key, name);
		else doneHere.delete(key);
		announcement = t(archived ? 'teacher.archive.done' : 'teacher.archive.restored', { name });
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
			'data-tip': label,
			disabled: busy.has(key),
			'aria-busy': busy.has(key) ? 'true' : undefined,
			'aria-label': t('teacher.row.for', { action: label, name }),
			onclick: () => void run(target, name, true),
		},
		icon('archive'),
	);
}

/**
 * The archive button of a lesson that is still running: it cannot be archived (join-class-remove-
 * lessons.md 2), and the button says why on hover, focus or tap instead of being missing.
 */
function waitingButton(target: RemovalTarget, name: string): m.Children {
	const key = removalKey(target);
	const reasonId = `archive-reason-${key}`;
	const reason = t('teacher.archive.running');

	return [
		m(
			'button.archive-control__button.archive-control__button--waiting',
			{
				type: 'button',
				'data-action': 'archive',
				'data-tip': reason,
				'aria-disabled': 'true',
				'aria-label': t('teacher.row.for', { action: t('teacher.archive.action'), name }),
				'aria-describedby': reasonId,
				'aria-expanded': reasonShown.has(key) ? 'true' : 'false',
				onclick: () => {
					if (reasonShown.has(key)) reasonShown.delete(key);
					else reasonShown.add(key);
				},
			},
			icon('archive'),
		),
		m(
			'p.archive-control__reason',
			{ id: reasonId, hidden: !reasonShown.has(key), role: 'note' },
			reason,
		),
	];
}

export interface ArchiveOptions {
	/** False for a lesson that is running: the button stays, waiting, and says why. */
	allowed?: boolean;
}

/** The archive button, or the done line (with "החזרה") once the item was archived on this screen. */
export function renderArchive(
	target: RemovalTarget,
	name: string,
	options: ArchiveOptions = {},
): m.Children {
	const key = removalKey(target);
	if (doneHere.has(key)) {
		return m('.archive-control__done', { 'data-archived': key, role: 'status' }, [
			m('span.archive-control__done-text', { dir: 'auto' }, t('teacher.archive.done', { name })),
			renderRestore(target, name),
		]);
	}
	if (options.allowed === false) return waitingButton(target, name);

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

	return {
		plans: plans.map((p) => (wasArchivedHere({ kind: 'plan', planId: p.planId }) ? unflag(p) : p)),
		lessons: lessons.map((l) =>
			wasArchivedHere({ kind: 'lesson', mainId: l.id }) ? unflag(l) : l,
		),
	};
}
