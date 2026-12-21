import m from 'mithril';
import {
	CLASS_NAME_MAX_LENGTH,
	LESSON_EXTRA_TITLE_MAX_LENGTH,
	cleanClassName,
	cleanExtraTitle,
	composeLessonName,
	getRandomUID,
	lessonNameBase,
} from '@freedi/shared-types';
import { ACCESS_REQUEST_PATH } from '@/lib/accessRequestPath';
import { t } from '@/lib/i18n';
import { startLesson } from '@/lib/lesson';
import { DEFAULT_CLASS_SIZE } from '@/lib/classroom/classSize';
import { writeClassSizeOnNewLesson } from '@/lib/classroom/classSizeApi';
import { rememberUnsavedClassSize } from './classSizeActions';
import { getUserState } from '@/lib/user';
import type { Unsubscribe } from '@/lib/firebase';
import { loadTeacherClasses, type TeacherClass } from '@/lib/teacherClasses';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { startFailureOf, type StartFailure } from './startFailure';
import { loadGameWithTitle } from '@/lib/classPlans';
import { planStateOf, type PlanState } from './planReadinessView';
import { goToPart } from './planParts';
import { getGame } from './planSource';
import { PlanStateLine } from './PlanStateLine';
import { captureException } from '@/lib/sentry';
import {
	chosenOptionId,
	classOptions,
	defaultClassName,
	resolveClass,
	type ClassOption,
} from './classChoice';

/**
 * "+ שיעור עם כיתה" (docs/ia/join-class-teacher-home.md 13): "איזו כיתה?" is one typed name,
 * opened with the class of her most recent lesson, with her classes under it as pills. A name
 * that matches a school class of hers is that class; any other is a class of her own. Then an
 * optional extra title, and the lesson's name as the server will compose it:
 * "<plan> - <class> - <extra>". Then the teacher lands on the console at Waiting, with the code.
 *
 * One form is open at a time, keyed by the game it plays. `newMainId` is made when
 * the form opens and kept until it succeeds or closes, so a retry after a failure
 * returns the lesson the server already made instead of a second one.
 */

type ClassesLoad = 'loading' | 'ready' | 'error';

const EMPTY_LIBRARY: TeacherLibrary = { plans: [], lessons: [], ready: false };

let openGameId: string | null = null;
let classes: TeacherClass[] = [];
let classesLoad: ClassesLoad = 'loading';
let library: TeacherLibrary = EMPTY_LIBRARY;
let stopLibrary: Unsubscribe | null = null;
/** What the teacher sees in "איזו כיתה?". */
let classText = '';
/** True once the field got its opening name, or she typed: it is not filled again. */
let classSettled = false;
/** She pressed "יצירה" with no class name. */
let classMissing = false;
let extraText = '';
let newMainId = '';
let openGameTitle = '';
/** What the teacher typed for "how many students"; empty counts as the default. */
let studentsText = '';
let busy = false;
let failure: StartFailure | null = null;
/** What the game on the form still lacks (a needs game); null until read, or when it cannot be read. */
let gate: PlanState | null = null;
/**
 * The class the teacher came from ("+ שיעור עם כיתה" on a class screen): in the field already
 * when the form opens. undefined = none; null = "בלי כיתה". Kept while the picker is open.
 */
let preferredClass: string | null | undefined;

export function preferClass(classId: string | null | undefined): void {
	preferredClass = classId;
}

export function isClassFormOpen(gameId: string): boolean {
	return openGameId === gameId;
}

function options(): ClassOption[] {
	return classOptions(classes, library.lessons);
}

/** Once her classes and her lessons are both read, the field opens with its name (once). */
function settleClass(): void {
	if (classSettled || classesLoad !== 'ready' || !library.ready) return;
	classText = defaultClassName(options(), preferredClass);
	classSettled = true;
}

async function loadClasses(): Promise<void> {
	const uid = getUserState().user?.uid;
	classesLoad = 'loading';
	if (!uid) {
		classesLoad = 'error';

		return;
	}
	try {
		classes = await loadTeacherClasses(uid);
		classesLoad = 'ready';
		settleClass();
	} catch (err) {
		captureException(err, { operation: 'classForm.loadClasses' });
		// a typed name cannot be checked against her school classes: the form waits for a retry
		classesLoad = 'error';
	} finally {
		m.redraw();
	}
}

function watchLessons(): void {
	stopLibrary?.();
	stopLibrary = null;
	const uid = getUserState().user?.uid;
	if (!uid) return;
	stopLibrary = watchLibrary(uid, (next) => {
		library = next;
		settleClass();
		m.redraw();
	});
}

/** Whether the form must refuse: a needs game that is not ready cannot start (planning IA 6). */
export function refusesStart(state: PlanState | null): boolean {
	return state !== null && state.applies && !state.ready;
}

/** The game that is open in the editor is judged as it is now; any other, as it was read. */
function gateNow(gameId: string): PlanState | null {
	const game = getGame();

	return game?.gameId === gameId ? planStateOf(game.title, game.snapshot) : gate;
}

/** Nobody waits for this: the form is there at once, and a refusal takes its place. The server refuses too. */
async function loadGate(planId: string, gameId: string): Promise<void> {
	gate = null;
	try {
		const found = await loadGameWithTitle(planId, gameId);
		if (openGameId !== gameId) return;
		gate = found ? planStateOf(found.title, found.snapshot) : null;
	} catch (err) {
		captureException(err, { operation: 'classForm.loadGate', planId, gameId });
	} finally {
		m.redraw();
	}
}

export function openClassForm(gameId: string, gameTitle: string, planId?: string): void {
	if (openGameId === gameId) return;
	openGameId = gameId;
	if (planId) void loadGate(planId, gameId);
	else gate = null;
	openGameTitle = gameTitle;
	classText = '';
	classSettled = false;
	classMissing = false;
	extraText = '';
	studentsText = '';
	newMainId = getRandomUID();
	busy = false;
	failure = null;
	classes = [];
	// before the library answers (it may at once): the field waits for her classes of this opening
	classesLoad = 'loading';
	library = EMPTY_LIBRARY;
	watchLessons();
	void loadClasses();
	m.redraw();
}

export function closeClassForm(): void {
	openGameId = null;
	gate = null;
	busy = false;
	failure = null;
	stopLibrary?.();
	stopLibrary = null;
}

function focusClassField(): void {
	document.querySelector<HTMLInputElement>('#class-form-class')?.focus();
}

async function submit(planId: string, gameId: string): Promise<void> {
	if (busy || classesLoad !== 'ready') return;
	const choice = resolveClass(classText, classes);
	if (!choice) {
		classMissing = true;
		m.redraw.sync();
		focusClassField();

		return;
	}
	busy = true;
	failure = null;
	m.redraw();
	try {
		const id = await startLesson({
			planId,
			gameId,
			classId: choice.classId,
			className: choice.className,
			extraTitle: cleanExtraTitle(extraText),
			newMainId,
		});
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

function setClassText(text: string): void {
	classText = text;
	classSettled = true;
	classMissing = false;
}

/** Her classes as choice pills: a press puts the name in the field. */
function classPills(): m.Children {
	const list = options();
	if (list.length === 0) return null;
	const chosen = chosenOptionId(classText, list);

	return m(
		'.class-form__pills',
		{ role: 'group', 'aria-label': t('teacher.lesson.class_yours') },
		list.map((option) =>
			m(
				'button.class-form__pill',
				{
					key: option.id,
					type: 'button',
					disabled: busy,
					'aria-pressed': chosen === option.id ? 'true' : 'false',
					'data-class': option.id,
					onclick: () => setClassText(option.name),
				},
				m('bdi', { dir: 'auto' }, option.name),
			),
		),
	);
}

/** "איזו כיתה?": one typed name, required; her classes under it. */
function classField(): m.Vnode {
	return m('.class-form__field', [
		m('label.teacher-home__label', { for: 'class-form-class' }, t('teacher.lesson.class_label')),
		m('input.teacher-home__input.class-form__class-input', {
			id: 'class-form-class',
			type: 'text',
			dir: 'auto',
			value: classText,
			maxlength: CLASS_NAME_MAX_LENGTH,
			placeholder: t('teacher.lesson.class_placeholder'),
			autocomplete: 'off',
			disabled: busy,
			'aria-required': 'true',
			'aria-invalid': classMissing ? 'true' : undefined,
			'aria-describedby': classMissing ? 'class-form-class-error' : undefined,
			'data-field': 'class-name',
			oninput: (e: Event) => setClassText((e.target as HTMLInputElement).value),
		}),
		classMissing
			? m(
					'p.class-form__error#class-form-class-error',
					{ role: 'alert' },
					t('teacher.lesson.class_invalid'),
				)
			: null,
		classPills(),
	]);
}

/** "כותרת נוספת": optional, added to the end of the lesson's name. */
function extraField(): m.Vnode {
	return m('.class-form__field', [
		m('label.teacher-home__label', { for: 'class-form-extra' }, t('teacher.lesson.extra_label')),
		m('input.teacher-home__input', {
			id: 'class-form-extra',
			type: 'text',
			dir: 'auto',
			value: extraText,
			maxlength: LESSON_EXTRA_TITLE_MAX_LENGTH,
			placeholder: t('teacher.lesson.extra_placeholder'),
			autocomplete: 'off',
			disabled: busy,
			'data-field': 'extra-title',
			oninput: (e: Event) => {
				extraText = (e.target as HTMLInputElement).value;
			},
		}),
	]);
}

/** The name the lesson will carry, as the server composes it. Information, not a field. */
function previewName(planTitle: string): string {
	const choice = resolveClass(classText, classes);

	return composeLessonName(
		lessonNameBase(planTitle, openGameTitle),
		choice?.className ?? cleanClassName(classText),
		extraText,
	);
}

function namePreview(planId: string): m.Vnode {
	const planTitle = library.plans.find((p) => p.planId === planId)?.title ?? '';

	return m('p.class-form__name', { 'data-field': 'lesson-name' }, [
		m('span.class-form__name-label', `${t('teacher.lesson.name_label')}: `),
		m('bdi.class-form__name-value', { dir: 'auto' }, previewName(planTitle)),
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
	if (kind === 'not_ready') return t('classPlan.start_not_ready');

	return kind === 'not_yours' ? t('teacher.copy.not_yours') : t('teacher.copy.failed');
}

/** The plan lacks something: the form says what, with a way to each, instead of a start that cannot work. */
function renderRefusal(
	planId: string,
	gameId: string,
	state: PlanState | null,
	onBack?: () => void,
): m.Vnode {
	return m('.class-form.class-form--refused', { 'data-testid': 'start-refused' }, [
		m('p.class-form__lead', t('classPlan.start_refused')),
		// In the editor a gap opens its part each time; from the plan page it leads into the editor.
		state
			? m(
					PlanStateLine,
					getGame()?.gameId === gameId ? { state, onPart: goToPart } : { state, planId, gameId },
				)
			: null,
		m('.class-form__actions', [
			m(
				'button.btn.btn--tertiary',
				{
					type: 'button',
					onclick: () => {
						closeClassForm();
						onBack?.();
					},
				},
				t('teacher.new.cancel'),
			),
		]),
	]);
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
		const state = gateNow(gameId);
		if (refusesStart(state)) return renderRefusal(planId, gameId, state, onBack);
		const loading = classesLoad === 'loading' || (classesLoad === 'ready' && !library.ready);
		const ready = classesLoad === 'ready' && library.ready;

		return m(
			'form.class-form',
			{
				novalidate: true,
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
				loading ? m('p.class-form__lead', t('plan.loading')) : null,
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
				ready ? [classField(), extraField(), namePreview(planId), studentsField()] : null,
				m('.class-form__actions', [
					m(
						'button.btn.btn--primary',
						{
							type: 'submit',
							'data-action': 'start-lesson',
							disabled: busy || !ready,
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
