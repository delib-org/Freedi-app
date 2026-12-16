import m from 'mithril';
import { getRandomUID } from '@freedi/shared-types';
import { ACCESS_REQUEST_PATH } from '@/lib/accessRequestPath';
import { t } from '@/lib/i18n';
import { startLesson } from '@/lib/lesson';
import { DEFAULT_CLASS_SIZE } from '@/lib/classroom/classSize';
import { writeClassSizeOnNewLesson } from '@/lib/classroom/classSizeApi';
import { rememberUnsavedClassSize } from './classSizeActions';
import { getUserState } from '@/lib/user';
import { loadTeacherClasses, type TeacherClass } from '@/lib/teacherClasses';
import { startFailureOf, type StartFailure } from './startFailure';
import { captureException } from '@/lib/sentry';
import {
	LESSON_NAME_MAX,
	defaultLessonName,
	freshDraft,
	onChoiceChanged,
	onTyped,
	submittedName,
	type LessonNameDraft,
} from './lessonNameDraft';

/**
 * "+ שיעור עם כיתה" (docs/ia/join-class-lesson-plan.md 5 and 6.4): an inline choice
 * "איזו כיתה?" among the teacher's active Studio classes plus "בלי כיתה". With no
 * classes it says so and offers one "יצירה" (the lesson is kept under the teacher).
 * Then the teacher lands on the console at Waiting, with the code.
 *
 * One form is open at a time, keyed by the game it plays. `newMainId` is made when
 * the form opens and kept until it succeeds or closes, so a retry after a failure
 * returns the lesson the server already made instead of a second one.
 */

type ClassesLoad = 'loading' | 'ready' | 'error';

let openGameId: string | null = null;
let classes: TeacherClass[] = [];
let classesLoad: ClassesLoad = 'loading';
/** undefined = nothing picked yet; null = "בלי כיתה"; a string = that class. */
let picked: string | null | undefined;
let newMainId = '';
let openGameTitle = '';
let nameDraft: LessonNameDraft = freshDraft('');
/** What the teacher typed for "how many students"; empty counts as the default. */
let studentsText = '';
let busy = false;
let failure: StartFailure | null = null;
/**
 * The class the teacher came from ("+ שיעור עם כיתה" on a class screen): chosen already when the
 * form opens. undefined = none; null = "בלי כיתה". Kept while the picker is open.
 */
let preferredClass: string | null | undefined;

export function preferClass(classId: string | null | undefined): void {
	preferredClass = classId;
}

export function isClassFormOpen(gameId: string): boolean {
	return openGameId === gameId;
}

function joinGameAndClass(game: string, className: string): string {
	return t('teacher.lesson.name_default', { game, class: className });
}

function suggestionFor(classId: string | null | undefined): string {
	const cls = classId ? (classes.find((c) => c.classId === classId)?.name ?? null) : null;

	return defaultLessonName(openGameTitle, cls, joinGameAndClass);
}

async function loadClasses(): Promise<void> {
	const uid = getUserState().user?.uid;
	classesLoad = 'loading';
	if (!uid) {
		classesLoad = 'error';
		if (typeof picked === 'string') picked = undefined;

		return;
	}
	try {
		const list = await loadTeacherClasses(uid);
		classes = list;
		classesLoad = 'ready';
		// a chosen-ahead class the teacher no longer has is not chosen; one she has names the lesson
		if (typeof picked === 'string' && !list.some((c) => c.classId === picked)) picked = undefined;
		else if (picked !== undefined) nameDraft = onChoiceChanged(nameDraft, suggestionFor(picked));
	} catch (err) {
		captureException(err, { operation: 'classForm.loadClasses' });
		classesLoad = 'error';
		// a class chosen ahead cannot be checked against her classes: choose nothing
		if (typeof picked === 'string') picked = undefined;
	} finally {
		m.redraw();
	}
}

export function openClassForm(gameId: string, gameTitle: string): void {
	if (openGameId === gameId) return;
	openGameId = gameId;
	openGameTitle = gameTitle;
	nameDraft = freshDraft(defaultLessonName(gameTitle, null, joinGameAndClass));
	studentsText = '';
	picked = preferredClass;
	newMainId = getRandomUID();
	busy = false;
	failure = null;
	classes = [];
	void loadClasses();
	m.redraw();
}

export function closeClassForm(): void {
	openGameId = null;
	busy = false;
	failure = null;
}

async function submit(planId: string, gameId: string): Promise<void> {
	if (busy) return;
	const noClasses = classesLoad === 'ready' && classes.length === 0;
	const classId = noClasses ? null : picked;
	const lessonName = submittedName(nameDraft);
	if (classId === undefined || lessonName === null) return;
	busy = true;
	failure = null;
	m.redraw();
	try {
		const id = await startLesson({ planId, gameId, classId, newMainId, lessonName });
		// The lesson is open and has no ratings yet; if N cannot be written the
		// lesson still opens and the console says so, with a retry.
		try {
			await writeClassSizeOnNewLesson(id, studentsText);
		} catch (err) {
			captureException(err, { operation: 'classForm.writeClassSize', planId, gameId });
			rememberUnsavedClassSize(id, studentsText);
		}
		closeClassForm();
		m.route.set(`/t/${id}`);
	} catch (err) {
		captureException(err, { operation: 'classForm.startLesson', planId, gameId });
		failure = startFailureOf(err);
	} finally {
		busy = false;
		m.redraw();
	}
}

function choice(id: string | null, label: string, value: string): m.Vnode {
	return m('label.class-form__choice', [
		m('input', {
			type: 'radio',
			name: 'class-choice',
			value,
			checked: picked === id,
			disabled: busy,
			'data-class': value,
			onchange: () => {
				picked = id;
				nameDraft = onChoiceChanged(nameDraft, suggestionFor(id));
			},
		}),
		m('bdi', { dir: 'auto' }, label),
	]);
}

/** "שם השיעור": above the class choice, prefilled, kept once she types. */
function nameField(): m.Vnode {
	return m('.class-form__name', [
		m('label.teacher-home__label', { for: 'class-form-name' }, t('teacher.lesson.name_label')),
		m('input.teacher-home__input', {
			id: 'class-form-name',
			type: 'text',
			value: nameDraft.text,
			maxlength: LESSON_NAME_MAX,
			required: true,
			disabled: busy,
			'data-field': 'lesson-name',
			oninput: (e: Event) => {
				nameDraft = onTyped((e.target as HTMLInputElement).value);
			},
		}),
	]);
}

/** "כמה תלמידים בכיתה?": after the class choice; empty counts as the default. */
function studentsField(): m.Vnode {
	return m('.class-form__students', [
		m(
			'label.teacher-home__label',
			{ for: 'class-form-students' },
			t('teacher.lesson.students_label'),
		),
		m('input.teacher-home__input.class-form__students-input', {
			id: 'class-form-students',
			type: 'number',
			inputmode: 'numeric',
			min: '1',
			step: '1',
			value: studentsText,
			placeholder: String(DEFAULT_CLASS_SIZE),
			disabled: busy,
			'data-field': 'class-size',
			'aria-describedby': 'class-form-students-help',
			oninput: (e: Event) => {
				studentsText = (e.target as HTMLInputElement).value;
			},
		}),
		m(
			'p.class-form__help#class-form-students-help',
			t('teacher.lesson.students_hint', { count: DEFAULT_CLASS_SIZE }),
		),
	]);
}

function failureText(kind: StartFailure): string {
	if (kind === 'not_approved') return t('teacher.lesson.not_approved');

	return kind === 'not_yours' ? t('teacher.copy.not_yours') : t('teacher.copy.failed');
}

export interface ClassFormAttrs {
	planId: string;
	gameId: string;
	/** Called after the form closes by "ביטול": the caller steps back to what it showed before. */
	onBack?: () => void;
}

export const ClassForm: m.Component<ClassFormAttrs> = {
	view({ attrs }) {
		const { planId, gameId, onBack } = attrs;
		if (openGameId !== gameId) return null;
		const noClasses = classesLoad === 'ready' && classes.length === 0;
		const ready = classesLoad === 'ready';
		const canSubmit =
			!busy && ready && (noClasses || picked !== undefined) && submittedName(nameDraft) !== null;

		return m(
			'form.class-form',
			{
				'aria-busy': busy ? 'true' : undefined,
				// opened from a button far away (the game screen's fixed bar): bring it into view
				oncreate: (vn: m.VnodeDOM) => {
					const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
					(vn.dom as HTMLElement).scrollIntoView({
						block: 'center',
						behavior: reduced ? 'auto' : 'smooth',
					});
				},
				onsubmit: (e: Event) => {
					e.preventDefault();
					void submit(planId, gameId);
				},
			},
			[
				classesLoad === 'loading' ? m('p.class-form__lead', t('plan.loading')) : null,
				classesLoad === 'error'
					? m('.class-form__error', { role: 'alert' }, [
							m('span', t('teacher.copy.failed')),
							m(
								'button.btn.btn--tertiary.btn--small',
								{ type: 'button', onclick: () => void loadClasses() },
								t('plan.error.retry'),
							),
						])
					: null,
				ready ? nameField() : null,
				ready && noClasses ? m('p.class-form__lead', t('teacher.lesson.no_classes')) : null,
				ready && !noClasses
					? m('fieldset.class-form__choices', [
							m('legend.class-form__lead', t('teacher.lesson.class_label')),
							...classes.map((c) => choice(c.classId, c.name, c.classId)),
							choice(null, t('teacher.lesson.class_none'), '__none'),
						])
					: null,
				ready ? studentsField() : null,
				m('.class-form__actions', [
					m(
						'button.btn.btn--primary',
						{
							type: 'submit',
							'data-action': 'start-lesson',
							disabled: !canSubmit,
							'aria-busy': busy ? 'true' : undefined,
						},
						busy ? t('teacher.lesson.busy') : t('teacher.new.create'),
					),
					m(
						'button.btn.btn--tertiary',
						{
							type: 'button',
							disabled: busy,
							onclick: () => {
								closeClassForm();
								onBack?.();
							},
						},
						t('teacher.new.cancel'),
					),
				]),
				failure
					? m('.class-form__error', { role: 'alert' }, [
							m('span', failureText(failure)),
							failure === 'not_approved'
								? m(
										m.route.Link,
										{ class: 'btn btn--tertiary btn--small', href: ACCESS_REQUEST_PATH },
										t('access.title'),
									)
								: null,
						])
					: null,
				busy ? m('.visually-hidden', { role: 'status' }, t('teacher.lesson.busy')) : null,
			],
		);
	},
};
