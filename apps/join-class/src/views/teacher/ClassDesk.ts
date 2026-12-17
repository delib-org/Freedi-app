import m from 'mithril';
import { AGORA_CLASSROOM } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import { classPathOf } from '@/lib/lessonLinks';
import {
	createSchoolClass,
	loadSchoolClasses,
	loadTeacherSchools,
	renameSchoolClass,
	setSchoolClassArchived,
	type SchoolClass,
	type TeacherSchool,
} from '@/lib/teacherClasses';
import { announceArchive } from './ArchiveControl';
import { askConfirm } from './ConfirmDialog';
import { icon, iconLabel } from './ConsoleIcon';
import { newClassErrorOf, schoolForNewClass, type NewClassError } from './classDeskLogic';

/**
 * The class desk (docs/ia/join-class-teacher-home.md 16): a teacher attached to a school opens
 * a class on the home, and renames, archives and restores it on the class's page and in the
 * archive. One module-level state, loaded by the home and by the class page; every change goes
 * through `agoraTeacherClass` and the list is read again after it.
 * The screen that uses it also draws `ConfirmDialog` and the archive announcer.
 */

type Load = 'idle' | 'loading' | 'ready' | 'error';

let uid = '';
let load: Load = 'idle';
let classes: SchoolClass[] = [];
let schools: TeacherSchool[] = [];
let formOpen = false;
let newName = '';
let newSchool = '';
let formError: NewClassError | 'failed' | null = null;
let busy = false;
let renamingId: string | null = null;
let renameText = '';
/** The class whose archive or restore failed, for "try again". */
let failedId: string | null = null;

async function read(): Promise<void> {
	try {
		[classes, schools] = await Promise.all([loadSchoolClasses(uid), loadTeacherSchools(uid)]);
		load = 'ready';
	} catch (err) {
		captureException(err, { operation: 'classDesk.read' });
		load = 'error';
	} finally {
		m.redraw();
	}
}

/** A screen opened: read her classes and schools, and close whatever form the last screen left. */
export function openClassDesk(userId: string): void {
	uid = userId;
	load = 'loading';
	formOpen = false;
	formError = null;
	renamingId = null;
	failedId = null;
	busy = false;
	void read();
}

export const deskLoad = (): Load => load;
export const deskClasses = (): readonly SchoolClass[] => classes;
/** Only a teacher attached to a school opens classes. */
export const canOpenClasses = (): boolean => load === 'ready' && schools.length > 0;
export const isRenamingClass = (classId: string): boolean => renamingId === classId;

// ---- a new class ---------------------------------------------------------------------

function closeForm(): void {
	formOpen = false;
	m.redraw.sync();
	document.querySelector<HTMLElement>('[data-action="new-class"]')?.focus();
}

async function submitNew(): Promise<void> {
	formError = newClassErrorOf(newName, newSchool, schools);
	if (formError || busy) {
		const field = formError === 'school' ? 'new-class-school' : 'new-class-name';
		document.getElementById(field)?.focus();

		return;
	}
	busy = true;
	const name = newName.trim();
	try {
		const classId = await createSchoolClass(name, schoolForNewClass(newSchool, schools));
		announceArchive(t('teacher.classes.created_done', { name }));
		formOpen = false;
		await read();
		m.route.set(classPathOf(classId));
	} catch (err) {
		captureException(err, { operation: 'classDesk.create' });
		formError = 'failed';
	} finally {
		busy = false;
		m.redraw();
	}
}

const ERROR_KEY: Record<NewClassError | 'failed', string> = {
	name: 'teacher.classes.name_missing',
	school: 'teacher.classes.school_missing',
	failed: 'teacher.classes.failed',
};

function renderSchoolChoice(): m.Children {
	if (schools.length < 2) return null;

	return [
		m('label.teacher-home__label', { for: 'new-class-school' }, t('teacher.classes.school_label')),
		m(
			'select.teacher-home__input#new-class-school',
			{
				required: true,
				disabled: busy,
				'aria-invalid': formError === 'school' ? 'true' : undefined,
				'aria-describedby': formError === 'school' ? 'new-class-error' : undefined,
				onchange: (e: Event) => {
					newSchool = (e.target as HTMLSelectElement).value;
					formError = null;
				},
			},
			[
				m('option', { value: '', selected: newSchool === '' }, ''),
				...schools.map((s) =>
					m('option', { value: s.schoolId, selected: newSchool === s.schoolId }, s.name),
				),
			],
		),
	];
}

function renderForm(): m.Vnode {
	return m(
		'form.teacher-home__form.class-desk__form',
		{
			novalidate: true,
			'aria-label': t('teacher.classes.new'),
			onsubmit: (e: Event) => {
				e.preventDefault();
				void submitNew();
			},
			onkeydown: (e: KeyboardEvent) => {
				if (e.key !== 'Escape' || busy) return;
				e.stopPropagation();
				closeForm();
			},
		},
		[
			m('label.teacher-home__label', { for: 'new-class-name' }, t('teacher.classes.name_label')),
			m('input.teacher-home__input#new-class-name', {
				type: 'text',
				value: newName,
				maxlength: AGORA_CLASSROOM.MAX_NAME_LENGTH,
				placeholder: t('teacher.classes.name_placeholder'),
				disabled: busy,
				required: true,
				'aria-invalid': formError === 'name' ? 'true' : undefined,
				'aria-describedby': formError === 'name' ? 'new-class-error' : undefined,
				oncreate: (vn: m.VnodeDOM) => (vn.dom as HTMLInputElement).focus(),
				oninput: (e: Event) => {
					newName = (e.target as HTMLInputElement).value;
					formError = null;
				},
			}),
			renderSchoolChoice(),
			m('.teacher-home__form-actions', [
				m(
					'button.btn.btn--primary',
					{ type: 'submit', disabled: busy, 'aria-busy': busy ? 'true' : undefined },
					t('teacher.classes.create'),
				),
				m(
					'button.btn.btn--tertiary',
					{ type: 'button', disabled: busy, onclick: closeForm },
					t('teacher.new.cancel'),
				),
			]),
			formError
				? m('.teacher-home__error#new-class-error', { role: 'alert' }, t(ERROR_KEY[formError]))
				: null,
		],
	);
}

/** "כיתה חדשה" beside the section's heading; nothing for a teacher with no school. */
export function renderNewClassButton(): m.Children {
	if (!canOpenClasses() || formOpen) return null;

	return m(
		'button.btn.btn--small.btn--icon.class-desk__new',
		{
			type: 'button',
			'data-action': 'new-class',
			onclick: () => {
				formOpen = true;
				newName = '';
				newSchool = '';
				formError = null;
			},
		},
		iconLabel('plus', t('teacher.classes.new')),
	);
}

export function renderNewClassForm(): m.Children {
	return canOpenClasses() && formOpen ? renderForm() : null;
}

// ---- one class: rename, archive, restore --------------------------------------------------

async function commitRename(agoraClass: SchoolClass): Promise<void> {
	const name = renameText.trim();
	if (!name || name === agoraClass.name) {
		renamingId = null;

		return;
	}
	busy = true;
	failedId = null;
	try {
		await renameSchoolClass(agoraClass.classId, name);
		announceArchive(t('teacher.classes.renamed_done', { name }));
		renamingId = null;
		await read();
	} catch (err) {
		captureException(err, { operation: 'classDesk.rename', classId: agoraClass.classId });
		failedId = agoraClass.classId;
	} finally {
		busy = false;
		m.redraw();
	}
}

async function setArchived(agoraClass: SchoolClass, archived: boolean): Promise<void> {
	if (busy) return;
	busy = true;
	failedId = null;
	m.redraw();
	try {
		await setSchoolClassArchived(agoraClass.classId, archived);
		const key = archived ? 'teacher.classes.archived_done' : 'teacher.classes.restored_done';
		announceArchive(t(key, { name: agoraClass.name }));
		await read();
	} catch (err) {
		captureException(err, {
			operation: archived ? 'classDesk.archive' : 'classDesk.restore',
			classId: agoraClass.classId,
		});
		failedId = agoraClass.classId;
	} finally {
		busy = false;
		m.redraw();
	}
}

function renderFailure(classId: string): m.Children {
	return failedId === classId
		? m('.teacher-home__error', { role: 'alert' }, t('teacher.classes.failed'))
		: null;
}

/** The class's name being changed, in place of the page title. */
export function renderClassRename(agoraClass: SchoolClass): m.Vnode {
	return m(
		'form.plan-overview__rename',
		{
			onsubmit: (e: Event) => {
				e.preventDefault();
				void commitRename(agoraClass);
			},
		},
		[
			m('input.teacher-home__input', {
				type: 'text',
				value: renameText,
				maxlength: AGORA_CLASSROOM.MAX_NAME_LENGTH,
				disabled: busy,
				'aria-label': t('teacher.classes.rename'),
				oncreate: (vn: m.VnodeDOM) => (vn.dom as HTMLInputElement).select(),
				oninput: (e: Event) => {
					renameText = (e.target as HTMLInputElement).value;
				},
			}),
			m('button.btn.btn--primary.btn--small', { type: 'submit', disabled: busy }, t('plan.save')),
			m(
				'button.btn.btn--tertiary.btn--small',
				{ type: 'button', disabled: busy, onclick: () => (renamingId = null) },
				t('teacher.new.cancel'),
			),
			renderFailure(agoraClass.classId),
		],
	);
}

/** Rename and archive, as icon buttons beside the class's name. */
export function renderClassTools(agoraClass: SchoolClass): m.Vnode {
	const named = (key: string): string =>
		t('teacher.row.for', { action: t(key), name: agoraClass.name });

	return m('.plan-overview__tools', [
		m(
			'button.icon-btn',
			{
				type: 'button',
				'data-action': 'rename-class',
				'data-tip': t('teacher.classes.rename'),
				'aria-label': named('teacher.classes.rename'),
				disabled: busy,
				onclick: () => {
					renameText = agoraClass.name;
					renamingId = agoraClass.classId;
					failedId = null;
				},
			},
			icon('pencil'),
		),
		m(
			'button.icon-btn',
			{
				type: 'button',
				'data-action': 'archive-class',
				'data-tip': t('teacher.archive.action'),
				'aria-label': named('teacher.archive.action'),
				disabled: busy,
				onclick: () =>
					askConfirm({
						title: t('teacher.classes.archive_title'),
						body: t('teacher.classes.archive_body'),
						yesLabel: t('teacher.archive.action'),
						destructive: false,
						run: () => void setArchived(agoraClass, true),
					}),
			},
			icon('archive'),
		),
		renderFailure(agoraClass.classId),
	]);
}

function renderRestore(agoraClass: SchoolClass): m.Vnode {
	return m(
		'button.btn.btn--small.archive-control__restore',
		{
			type: 'button',
			'data-action': 'restore-class',
			disabled: busy,
			'aria-label': t('teacher.row.for', {
				action: t('teacher.row.restore'),
				name: agoraClass.name,
			}),
			onclick: () => void setArchived(agoraClass, false),
		},
		t('teacher.row.restore'),
	);
}

/** The strip on an archived class's page: what it is, and "החזרה". */
export function renderClassArchivedStrip(agoraClass: SchoolClass): m.Vnode {
	return m(
		'.archive-control__strip',
		{ role: 'status', 'data-archived-class': agoraClass.classId },
		[
			icon('archive'),
			m('span.archive-control__strip-text', t('teacher.classes.archived')),
			renderRestore(agoraClass),
			renderFailure(agoraClass.classId),
		],
	);
}

export function archivedClasses(): SchoolClass[] {
	return classes.filter((c) => c.archived);
}

/** The archive's rows of classes: the name (a link to the class's games) and "החזרה". */
export function renderArchivedClassRows(): m.Vnode[] {
	return archivedClasses().map((c) =>
		m('li.teacher-home__row', { key: c.classId, 'data-archived-class': c.classId }, [
			m(
				'h4.teacher-home__row-title',
				{ dir: 'auto' },
				m(m.route.Link, { class: 'teacher-home__row-link', href: classPathOf(c.classId) }, c.name),
			),
			m('.teacher-home__archive-actions', [renderRestore(c), renderFailure(c.classId)]),
		]),
	);
}
