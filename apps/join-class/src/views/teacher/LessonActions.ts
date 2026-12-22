import m from 'mithril';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import {
	lessonRowActionsOf,
	planFromOldGame,
	pauseLesson,
	restartLesson,
	resumeLesson,
	type LessonRowAction,
} from '@/lib/lessonRowActions';
import { canDeleteForGood } from '@/lib/permanentDelete';
import { lessonRemovable, removalKey, type RemovalTarget } from '@/lib/removalTargets';
import { getUserState } from '@/lib/user';
import { announceArchive, archiveNow, isArchiveBusy, renderArchiveFailure } from './ArchiveControl';
import { askConfirm } from './ConfirmDialog';
import { confirmDelete, isDeleteBusy, renderDeleteFailure } from './DeleteControl';
import type { ConsoleIconName } from './ConsoleIcon';
import { closeMenu, renderFoldedMenu, type MenuItem } from './foldedMenu';

/**
 * The actions of one lesson on a list (docs/ia/join-class-teacher-home.md 14): pause or resume,
 * start again, make a plan of an old game that has none, archive, delete permanently (who made it); only the ones its state allows. On a wide row they are icon buttons with
 * a popup name. On a narrow row they fold behind one "more" button into a menu of icon and word.
 * One DOM for both: the row's own width decides (a container query in the styles).
 * The screen that draws rows also draws `ConfirmDialog` and the archive announcer.
 */

const ICON: Record<LessonRowAction, ConsoleIconName> = {
	pause: 'pause',
	resume: 'play',
	restart: 'reset',
	archive: 'archive',
	plan: 'pencil',
	delete: 'trash',
};

const LABEL_KEY: Record<LessonRowAction, string> = {
	pause: 'teacher.actions.pause',
	resume: 'teacher.actions.resume',
	restart: 'teacher.actions.restart',
	archive: 'teacher.archive.action',
	plan: 'teacher.actions.plan',
	delete: 'teacher.delete.action',
};

/** The moves that only change the lesson's status: no row leaves the list. */
type StatusAction = Exclude<LessonRowAction, 'archive' | 'delete' | 'plan'>;

const DONE_KEY: Record<StatusAction, string> = {
	pause: 'teacher.actions.paused_done',
	resume: 'teacher.actions.resumed_done',
	restart: 'teacher.actions.restarted_done',
};

/** Lessons with a status move on its way: lesson id -> the action. */
const busy = new Map<string, LessonRowAction>();
/** Lessons whose last move failed: lesson id -> the action, for "try again". */
const failed = new Map<string, StatusAction | 'plan'>();

/**
 * The lesson whose row owes the keyboard its focus. An action changes which buttons a row has
 * (pause becomes resume, "start again" leaves a game back at step 1), and the row can move to
 * another list. The pressed button is then gone and focus would fall to the page. While the debt
 * stands, the row gives focus to its first control each time it is drawn and finds focus lost.
 */
let focusOwed: string | null = null;

function forgiveFocus(): void {
	if (focusOwed === null) return;
	focusOwed = null;
	document.removeEventListener('focusin', onFocusElsewhere, true);
}

/** She moved on by herself: nothing is owed any more. */
function onFocusElsewhere(event: FocusEvent): void {
	const target = event.target;
	if (!(target instanceof Element) || focusOwed === null) return;
	if (target.closest(`[data-row-of="${focusOwed}"]`)) return;
	forgiveFocus();
}

function oweFocus(id: string): void {
	forgiveFocus();
	focusOwed = id;
	document.addEventListener('focusin', onFocusElsewhere, true);
}

function focusIsLost(): boolean {
	const active = document.activeElement;
	if (!(active instanceof HTMLElement) || active === document.body || !active.isConnected) {
		return true;
	}

	return active instanceof HTMLButtonElement && active.disabled;
}

/** Called each time a row's actions are drawn: pay the debt when focus has nowhere to be. */
function payFocus(dom: Element, id: string): void {
	if (focusOwed !== id || busy.has(id) || !focusIsLost()) return;
	const row = dom.closest('li') ?? dom;
	const controls = [...row.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')];
	// a folded row shows only its "more" button, a wide row only its icon buttons
	const next = controls.find((el) => el.offsetParent !== null) ?? controls[0];
	next?.focus();
}

/** A screen opened: forget the last one's menus and failures. */
export function resetLessonActions(): void {
	busy.clear();
	failed.clear();
	closeMenu();
	forgiveFocus();
}

async function runStatus(
	entry: ClassLessonEntry,
	name: string,
	action: StatusAction,
): Promise<void> {
	if (busy.has(entry.id)) return;
	busy.set(entry.id, action);
	failed.delete(entry.id);
	oweFocus(entry.id);
	m.redraw();
	try {
		if (action === 'pause') await pauseLesson(entry.id);
		else if (action === 'resume') await resumeLesson(entry.id);
		else await restartLesson(entry.id);
		announceArchive(t(DONE_KEY[action], { name }));
	} catch (err) {
		captureException(err, { operation: `lessonActions.${action}`, mainId: entry.id });
		failed.set(entry.id, action);
	} finally {
		busy.delete(entry.id);
		m.redraw();
	}
}

/** An old game with no plan becomes one: its questions and settings, ready to edit and play again. */
async function makePlan(entry: ClassLessonEntry): Promise<void> {
	if (busy.has(entry.id)) return;
	busy.set(entry.id, 'plan');
	failed.delete(entry.id);
	m.redraw();
	try {
		m.route.set(await planFromOldGame(entry));
	} catch (err) {
		captureException(err, { operation: 'lessonActions.plan', mainId: entry.id });
		failed.set(entry.id, 'plan');
	} finally {
		busy.delete(entry.id);
		m.redraw();
	}
}

function press(entry: ClassLessonEntry, name: string, action: LessonRowAction): void {
	const target: RemovalTarget = { kind: 'lesson', mainId: entry.id };
	if (action === 'plan') {
		void makePlan(entry);

		return;
	}
	if (action === 'delete') {
		confirmDelete(target, name, { running: !lessonRemovable(entry) });

		return;
	}
	if (action === 'archive') {
		askConfirm({
			title: t('teacher.actions.archive_title'),
			body: t('teacher.actions.archive_body'),
			yesLabel: t('teacher.archive.action'),
			destructive: false,
			run: () => void archiveNow(target, name),
		});

		return;
	}
	if (action === 'restart') {
		askConfirm({
			title: t('teacher.actions.restart_title'),
			body: t('teacher.actions.restart_body'),
			yesLabel: t('teacher.actions.restart_yes'),
			destructive: false,
			run: () => void runStatus(entry, name, 'restart'),
		});

		return;
	}
	void runStatus(entry, name, action);
}

function itemOf(entry: ClassLessonEntry, name: string, action: LessonRowAction): MenuItem {
	const target: RemovalTarget = { kind: 'lesson', mainId: entry.id };

	return {
		action,
		icon: ICON[action],
		label: t(LABEL_KEY[action]),
		name,
		disabled: busy.has(entry.id) || isArchiveBusy(target) || isDeleteBusy(target),
		busy: busy.get(entry.id) === action || (action === 'delete' && isDeleteBusy(target)),
		archiveKey: action === 'archive' ? removalKey(target) : undefined,
		onpick: () => press(entry, name, action),
	};
}

/** "Could not: pause" with "try again", on its own line under the row. */
export function renderLessonActionFailure(entry: ClassLessonEntry, name: string): m.Children {
	const action = failed.get(entry.id);
	const target: RemovalTarget = { kind: 'lesson', mainId: entry.id };
	if (!action) return [renderArchiveFailure(target, name), renderDeleteFailure(target, name)];

	return m('.teacher-home__error', { role: 'alert' }, [
		m('span', t('console.failed', { label: t(LABEL_KEY[action]) })),
		m(
			'button.btn.btn--tertiary.btn--small',
			{
				type: 'button',
				onclick: () => void (action === 'plan' ? makePlan(entry) : runStatus(entry, name, action)),
			},
			t('console.retry'),
		),
	]);
}

/** The action buttons of a lesson row, or nothing when its state allows none. */
export function renderLessonActions(entry: ClassLessonEntry, name: string): m.Children {
	const actions = lessonRowActionsOf(
		entry,
		canDeleteForGood({ kind: 'lesson', mainId: entry.id }, [entry], getUserState().user?.uid),
	);

	return renderFoldedMenu(
		entry.id,
		name,
		actions.map((action) => itemOf(entry, name, action)),
		{
			'data-lesson-actions': entry.id,
			'data-row-of': entry.id,
			oncreate: (vnode: m.VnodeDOM) => payFocus(vnode.dom, entry.id),
			onupdate: (vnode: m.VnodeDOM) => payFocus(vnode.dom, entry.id),
		},
	);
}
