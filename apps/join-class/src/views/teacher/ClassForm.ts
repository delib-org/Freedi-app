import m from 'mithril';
import {
	CLASS_NAME_MAX_LENGTH,
	LESSON_EXTRA_TITLE_MAX_LENGTH,
	cleanClassName,
	composeLessonName,
	lessonNameBase,
	needsRulesOf,
} from '@freedi/shared-types';
import { ACCESS_REQUEST_PATH } from '@/lib/accessRequestPath';
import { t } from '@/lib/i18n';
import { gamePathOf } from '@/lib/lessonLinks';
import { chosenOptionId, resolveClass } from './classChoice';
import {
	changeStudents,
	closeClassForm,
	focusClassField,
	formOptions,
	formState,
	isFormReady,
	isTypingClass,
	loadFormClasses,
	pickClass,
	refusesStart,
	setExtraText,
	setStudentsText,
	studentsCount,
	submitClassForm,
	typeClass,
	type GameToStart,
} from './classFormState';
import { kindOf, PLAN_KIND } from './planKinds';
import { gapHref, planStateOf, type PlanState } from './planReadinessView';
import { PlanStateLine } from './PlanStateLine';
import type { StartFailure } from './startFailure';

/**
 * "עם איזו כיתה משחקים?" (docs/ia/join-class-teacher-home.md 13, board 5): her classes as pills
 * with the class of her most recent game chosen, "כיתה אחרת" for a typed name (a name that matches
 * a school class of hers is that class), how many students, an optional extra title that joins the
 * game's name, and the gold start. Then the teacher lands on the console, with the code.
 */

function classPills(): m.Children {
	const { busy, classText } = formState();
	const options = formOptions();
	if (options.length === 0) return null;
	const chosen = chosenOptionId(classText, options);

	return m('.class-form__pills', { role: 'group', 'aria-labelledby': 'class-form-title' }, [
		options.map((option) =>
			m(
				'button.class-form__pill',
				{
					key: option.id,
					type: 'button',
					disabled: busy,
					'aria-pressed': !isTypingClass() && chosen === option.id ? 'true' : 'false',
					'data-class': option.id,
					onclick: () => pickClass(option.name),
				},
				m('bdi', { dir: 'auto' }, option.name),
			),
		),
		m(
			'button.class-form__pill.class-form__pill--other',
			{
				type: 'button',
				disabled: busy,
				'aria-pressed': isTypingClass() ? 'true' : 'false',
				'data-action': 'other-class',
				onclick: () => {
					typeClass('');
					focusClassField();
				},
			},
			t('teacher.lesson.class_other'),
		),
	]);
}

function classNameField(): m.Children {
	if (!isTypingClass()) return null;
	const { busy, classMissing, classText } = formState();

	return m('.class-form__field', [
		m('label.teacher-home__label', { for: 'class-form-class' }, t('teacher.classes.name_label')),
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
			oninput: (e: Event) => typeClass((e.target as HTMLInputElement).value),
		}),
		classMissing
			? m(
					'p.class-form__error#class-form-class-error',
					{ role: 'alert' },
					t('teacher.lesson.class_invalid'),
				)
			: null,
	]);
}

function stepButton(by: 1 | -1): m.Vnode {
	return m(
		'button.stepper__button',
		{
			type: 'button',
			disabled: formState().busy || (by < 0 && studentsCount() <= 1),
			'aria-label': t(by > 0 ? 'teacher.lesson.students_more' : 'teacher.lesson.students_fewer'),
			onclick: () => changeStudents(by),
		},
		by > 0 ? '+' : '−',
	);
}

/** "10 קבוצות של 3": what the number means in a needs game, whose group size is a rule of the plan. */
function groupsText(game: GameToStart | null): string {
	if (!game || kindOf(game.snapshot) !== PLAN_KIND.needs) return '';
	const size = needsRulesOf(game.snapshot.settings).tableSize;
	const groups = Math.max(1, Math.floor(studentsCount() / size));

	return groups === 1
		? t('teacher.lesson.groups_one', { size })
		: t('teacher.lesson.groups', { n: groups, size });
}

/** Asked after the class. The number is what the class's scores are counted out of. */
function studentsField(game: GameToStart | null): m.Vnode {
	return m('.class-form__students', [
		m(
			'label.class-form__question',
			{ for: 'class-form-students' },
			t('teacher.lesson.students_label'),
		),
		m('.class-form__students-row', [
			m('.stepper', [
				stepButton(-1),
				m('input.stepper__value', {
					id: 'class-form-students',
					type: 'number',
					inputmode: 'numeric',
					min: '1',
					step: '1',
					value: formState().studentsText,
					placeholder: String(studentsCount()),
					disabled: formState().busy,
					'data-field': 'class-size',
					oninput: (e: Event) => setStudentsText((e.target as HTMLInputElement).value),
				}),
				stepButton(1),
			]),
			m('p.class-form__help', { role: 'status' }, groupsText(game)),
		]),
	]);
}

/** The name the game will carry, as the server composes it. Information, not a field. */
function namePreview(planId: string): m.Vnode {
	const { library, gameTitle, classText, classes, extraText } = formState();
	const planTitle = library.plans.find((p) => p.planId === planId)?.title ?? '';
	const name = composeLessonName(
		lessonNameBase(planTitle, gameTitle),
		resolveClass(classText, classes)?.className ?? cleanClassName(classText),
		extraText,
	);

	return m('p.class-form__name', { 'data-field': 'lesson-name' }, [
		m('span.class-form__name-label', `${t('teacher.lesson.name_label')}: `),
		m('bdi.class-form__name-value', { dir: 'auto' }, name),
	]);
}

/** "כותרת נוספת": optional and rare, so it waits behind its own name, with the full name under it. */
function extraField(planId: string): m.Vnode {
	const { busy, extraText } = formState();

	return m('details.class-form__more', [
		m('summary.class-form__more-toggle', t('teacher.lesson.extra_label')),
		m('input.teacher-home__input', {
			id: 'class-form-extra',
			type: 'text',
			dir: 'auto',
			value: extraText,
			maxlength: LESSON_EXTRA_TITLE_MAX_LENGTH,
			placeholder: t('teacher.lesson.extra_placeholder'),
			'aria-label': t('teacher.lesson.extra_label'),
			autocomplete: 'off',
			disabled: busy,
			'data-field': 'extra-title',
			oninput: (e: Event) => setExtraText((e.target as HTMLInputElement).value),
		}),
		namePreview(planId),
	]);
}

const FAILURE_KEY: Record<StartFailure, string> = {
	not_approved: 'teacher.lesson.not_approved',
	not_ready: 'classPlan.start_not_ready',
	not_yours: 'teacher.copy.not_yours',
	failed: 'teacher.copy.failed',
};

function renderFailure(failure: StartFailure | null): m.Children {
	if (!failure) return null;

	return m('.class-form__error', { role: 'alert' }, [
		m('span', t(FAILURE_KEY[failure])),
		failure === 'not_approved'
			? m(
					m.route.Link,
					{ class: 'btn btn--tertiary btn--small', href: ACCESS_REQUEST_PATH },
					t('access.title'),
				)
			: null,
	]);
}

function renderClassesError(): m.Children {
	if (formState().classesLoad !== 'error') return null;

	return m('.class-form__error', { role: 'alert' }, [
		m('span', t('teacher.copy.failed')),
		m(
			'button.btn.btn--tertiary.btn--small',
			{ type: 'button', onclick: () => void loadFormClasses() },
			t('plan.error.retry'),
		),
	]);
}

function cancelButton(onBack?: () => void): m.Vnode {
	return m(
		'button.btn.btn--tertiary',
		{
			type: 'button',
			disabled: formState().busy,
			onclick: () => {
				closeClassForm();
				onBack?.();
			},
		},
		t('teacher.new.cancel'),
	);
}

/** The plan lacks something: the form says what, with a way to each, instead of a start that cannot work. */
function renderRefusal(attrs: ClassFormAttrs, state: PlanState): m.Vnode {
	const { planId, gameId } = attrs;

	return m('.class-form.class-form--refused', { 'data-testid': 'start-refused' }, [
		m('p.class-form__lead', t('classPlan.start_refused')),
		m(PlanStateLine, { state, planId, gameId }),
		m('.class-form__actions', [
			m(
				m.route.Link,
				{
					class: 'btn btn--gold',
					href: state.lines[0]
						? gapHref(planId, gameId, state.lines[0])
						: gamePathOf(planId, gameId),
					'data-action': 'continue-plan',
				},
				t('classPlan.continue'),
			),
			attrs.pinned ? null : cancelButton(attrs.onBack),
		]),
	]);
}

function startWords(): string {
	const { busy, classText } = formState();
	if (busy) return t('teacher.lesson.busy');
	const name = cleanClassName(classText);

	return name === '' ? t('teacher.lesson.open') : t('teacher.lesson.open_for', { class: name });
}

function startHint(game: GameToStart | null): string {
	const code = t('teacher.lesson.code_hint');
	if (!game || kindOf(game.snapshot) !== PLAN_KIND.needs) return code;

	return `${code} ${t('teacher.lesson.clock_hint', { button: t('needs.bar.start') })}`;
}

/** Opened from a button far away: bring it into view. A form that is part of the page stays put. */
function scrollToForm(dom: Element): void {
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	dom.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
}

export interface ClassFormAttrs {
	planId: string;
	gameId: string;
	/** The game as the page knows it now; without it the form uses what it read when it opened. */
	game?: GameToStart;
	/** The form is a part of the page: always open, so there is no "ביטול". */
	pinned?: boolean;
	/** Called after the form closes by "ביטול": the caller steps back to what it showed before. */
	onBack?: () => void;
}

export const ClassForm: m.Component<ClassFormAttrs> = {
	view({ attrs }) {
		const { planId, gameId, pinned } = attrs;
		const { openGameId, busy, failure, classesLoad } = formState();
		if (openGameId !== gameId) return null;
		const game = attrs.game ?? formState().game;
		const state = game ? planStateOf(game.title, game.snapshot) : null;
		if (state && refusesStart(state)) return renderRefusal(attrs, state);
		const ready = isFormReady();

		return m(
			'form.class-form',
			{
				novalidate: true,
				'aria-labelledby': 'class-form-title',
				'aria-busy': busy ? 'true' : undefined,
				oncreate: (vn: m.VnodeDOM) => (pinned ? undefined : scrollToForm(vn.dom)),
				onsubmit: (e: Event) => {
					e.preventDefault();
					void submitClassForm(planId, gameId);
				},
			},
			[
				m('h2.class-form__title', { id: 'class-form-title' }, t('teacher.lesson.class_label')),
				!ready && classesLoad !== 'error' ? m('p.class-form__lead', t('plan.loading')) : null,
				renderClassesError(),
				ready ? [classPills(), classNameField(), studentsField(game), extraField(planId)] : null,
				m('.class-form__actions', [
					m(
						'button.btn.btn--gold.btn--big.class-form__start',
						{
							type: 'submit',
							'data-action': 'start-lesson',
							disabled: busy || !ready,
							'aria-busy': busy ? 'true' : undefined,
						},
						startWords(),
					),
					pinned ? null : cancelButton(attrs.onBack),
				]),
				m('p.class-form__help', startHint(game)),
				renderFailure(failure),
				busy ? m('.visually-hidden', { role: 'status' }, t('teacher.lesson.busy')) : null,
			],
		);
	},
};
