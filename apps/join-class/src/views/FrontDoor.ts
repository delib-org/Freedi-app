import m from 'mithril';
import { UpdateLine, VersionLabel } from '@/components/UpdateLine';
import { appVersionState } from '@/lib/appVersion';
import { t } from '@/lib/i18n';
import { CLASS_CODE_LENGTH, toCodeDigits } from '@/lib/lessonCore';
import { doorSign, doorSky } from '@/views/doorScene';
import { ReturnToGame } from '@/views/doorReturn';

/**
 * `/` - the front door (IA 13.2). Two doors on one screen, nothing to scroll:
 * the student's, the six digits of the class code, is the page's main action;
 * the teacher's, "כניסת מורים", leads to `/t`, which asks for sign-in.
 * Most students never see this page (the QR opens `/c/:code`), so it is a lazy
 * chunk (views/doorRoutes.ts).
 *
 * One input, not six boxes (paste, autofill and screen readers all work). It lies
 * over six drawn tiles and shows no text of its own: each tile shows its digit.
 * No `maxlength`: a pasted "482 913" or a whole join link must not be cut off;
 * every input event keeps the digits and slices to six. Six digits submit by
 * themselves. A phone that was in a game today gets one button back to it (doorReturn.ts). A code the resolver sent back (`?code=` + `?error=`) is shown
 * filled in and selected, and is never re-sent until the student changes it.
 * The box takes focus only then: on a plain arrival it would open the phone
 * keyboard over the page.
 */

export type DoorError = 'unknown' | 'offline' | 'tooMany';

const TILES = Array.from({ length: CLASS_CODE_LENGTH }, (_, index) => index);
const TEACHER_ROUTE = '/t';

let value = '';
let error: DoorError | null = null;
let armed = true;
let invalidNoMessage = false;

function paramOf(name: string): string | undefined {
	const raw = m.route.param(name);

	return typeof raw === 'string' ? raw : undefined;
}

function goToCode(code: string): void {
	m.route.set(`/c/${code}`);
}

function onInput(event: Event): void {
	const input = event.target as HTMLInputElement;
	const next = toCodeDigits(input.value);
	input.value = next;
	if (next !== value) armed = true;
	value = next;
	error = null;
	invalidNoMessage = false;
	if (armed && value.length === CLASS_CODE_LENGTH) goToCode(value);
}

function onSubmit(event: Event): void {
	event.preventDefault();
	if (value.length === CLASS_CODE_LENGTH) {
		goToCode(value);

		return;
	}
	// Fewer than six digits: stay here, mark the field, say nothing (the six tiles already count).
	invalidNoMessage = true;
	(document.getElementById('door-code') as HTMLInputElement | null)?.focus();
}

function errorTitleKey(kind: DoorError): string {
	if (kind === 'offline') return 'lesson.code.offline';
	if (kind === 'tooMany') return 'lesson.code.tooMany';

	return 'lesson.code.unknown.title';
}

function errorBlock(): m.Children {
	if (!error) return null;

	return m('.door__error#door-error', { role: 'alert' }, [
		m('p.door__error-title', t(errorTitleKey(error))),
		error === 'unknown' ? m('p.door__error-body', t('lesson.code.unknown.body')) : null,
	]);
}

/** The six tiles, each with its digit; the next one to fill is marked while the box has focus. */
function tiles(): m.Vnode {
	return m(
		'.code-box__tiles',
		{ 'aria-hidden': 'true' },
		TILES.map((tile) =>
			m(
				'span.code-box__tile',
				{ key: tile, class: tile === value.length ? 'code-box__tile--next' : undefined },
				value.charAt(tile),
			),
		),
	);
}

/**
 * The input's own caret is not drawn, so it must be where the tiles say it is: after the
 * last digit. A tap in the middle of the box would otherwise put the next digit there.
 */
function caretToEnd(event: Event): void {
	const input = event.target as HTMLInputElement;
	input.setSelectionRange(input.value.length, input.value.length);
}

function selectReturnedCode(vnode: m.VnodeDOM): void {
	if (!value) return;
	const input = vnode.dom as HTMLInputElement;
	input.focus();
	input.select();
}

function codeBox(): m.Vnode {
	const invalid = error !== null || invalidNoMessage;

	return m('.code-box', { class: invalid ? 'code-box--invalid' : undefined }, [
		tiles(),
		m('input.code-box__input#door-code', {
			type: 'text',
			inputmode: 'numeric',
			pattern: '[0-9]*',
			autocomplete: 'one-time-code',
			autocapitalize: 'off',
			spellcheck: false,
			dir: 'ltr',
			value,
			'aria-describedby': error ? 'door-error' : undefined,
			'aria-invalid': invalid ? 'true' : undefined,
			oninput: onInput,
			onclick: caretToEnd,
			oncreate: selectReturnedCode,
		}),
	]);
}

function studentDoor(): m.Vnode {
	return m('form.front-door__student', { novalidate: true, onsubmit: onSubmit }, [
		m(ReturnToGame),
		m('h1.front-door__ask', m('label', { for: 'door-code' }, t('front.code.label'))),
		codeBox(),
		errorBlock(),
		m('button.btn.btn--primary.door__enter', { type: 'submit' }, t('door.code.enter')),
	]);
}

function teacherMark(): m.Vnode {
	return m(
		'svg.front-door__teacher-mark',
		{ viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
		[
			m('path', { d: 'M12 4 1.5 9.2 12 14.4l8.5-4.2v5.3h2V9.2z' }),
			m('path', { d: 'M6 13.6v3.1c0 1.6 2.7 2.9 6 2.9s6-1.3 6-2.9v-3.1l-6 3z' }),
		],
	);
}

/** The teacher's door: the same words as the sign-in screen's title, one name for one place. */
function teacherDoor(): m.Vnode {
	return m(
		'nav.front-door__teacher',
		m(m.route.Link, { class: 'btn btn--secondary front-door__start', href: TEACHER_ROUTE }, [
			teacherMark(),
			m('span', t('login.title')),
		]),
	);
}

export const FrontDoor: m.Component = {
	oninit() {
		const code = toCodeDigits(paramOf('code') ?? '');
		value = code;
		const flagged = paramOf('error');
		error =
			flagged === 'offline' || flagged === 'unknown' || flagged === 'tooMany' ? flagged : null;
		armed = code === '';
		invalidNoMessage = false;
	},

	view() {
		return m(
			'main.door.front-door',
			{ class: appVersionState.outdated ? 'front-door--update' : '' },
			[doorSky(), m(UpdateLine), doorSign(), studentDoor(), teacherDoor(), m(VersionLabel)],
		);
	},
};
