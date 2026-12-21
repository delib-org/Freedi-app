import m from 'mithril';
import '@/styles/teacher.scss';
import '@/styles/access-request.scss';
import '@/styles/mulberry/door.scss';
import { AGORA_ACCESS } from '@freedi/shared-types';
import type { AccessStatusRow } from '@freedi/shared-types';
import { BrandLogo } from '@/components/BrandLogo';
import { ACCESS_REQUEST_PATH } from '@/lib/accessRequestPath';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import { setFollowLessonLanguage } from '@/lib/store';
import {
	accessFormErrors,
	accessScreenOf,
	isAlreadyDecided,
	loadAccessStatus,
	loadLinkedSchool,
	submitAccess,
	submitFailureOf,
	withdrawAccess,
	type AccessField,
	type AccessForm,
	type AccessStatus,
	type LinkedSchool,
} from '@/lib/teacherAccess';
import { getUserState, signOut } from '@/lib/user';
import { SplashLoader } from '@/views/Splash';
import { TEACHER_HOME_PATH } from './TeacherBackBar';

/**
 * `/teach/request[?school=<id>]` - ask to teach at a school, and see where the
 * request stands (docs/ia/join-class-teacher-signup.md). Google-signed-in only:
 * the route guard sends everyone else to /login and back here.
 */

interface FieldOptions {
	max: number;
	multiline?: boolean;
	autocomplete?: string;
}

function schoolParam(): string | undefined {
	const value: unknown = m.route.param('school');

	return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function goHome(): void {
	m.route.set(TEACHER_HOME_PATH, undefined, { replace: true });
}

export function AccessRequest(): m.Component {
	const form: AccessForm = { fullName: '', schoolNameText: '', city: '', note: '' };
	let schoolId: string | undefined;
	let school: LinkedSchool = { kind: 'none' };
	let status: AccessStatus | null = null;
	let statusFailed = false;
	let loadId = 0;
	let touched = false;
	let busy = false;
	let confirming = false;
	let actionError: string | null = null;

	async function load(): Promise<void> {
		const uid = getUserState().user?.uid;
		if (!uid) return;
		const id = ++loadId;
		status = null;
		statusFailed = false;
		try {
			// The status first: it claims an email invitation, so the school read after it sees the result.
			const nextStatus = await loadAccessStatus();
			const nextSchool = await loadLinkedSchool(schoolId, uid);
			if (id !== loadId) return;
			status = nextStatus;
			school = nextSchool;
			if (accessScreenOf(status, school, schoolId).kind === 'already_in') goHome();
		} catch (error) {
			if (id !== loadId) return;
			captureException(error, { operation: 'accessRequest.load' });
			statusFailed = true;
		}
		m.redraw();
	}

	function start(): void {
		schoolId = schoolParam();
		school = { kind: 'none' };
		touched = false;
		confirming = false;
		actionError = null;
		void load();
	}

	async function submit(): Promise<void> {
		touched = true;
		actionError = null;
		if (busy || Object.keys(accessFormErrors(form, schoolId)).length > 0) return;
		busy = true;
		m.redraw();
		try {
			await submitAccess(form, schoolId);
			await load();
		} catch (error) {
			const failure = submitFailureOf(error);
			if (failure === 'already_in') goHome();
			else if (failure === 'unknown_school') school = { kind: 'unknown' };
			else if (failure === 'limit') actionError = 'access.err_limit';
			else {
				captureException(error, { operation: 'accessRequest.submit' });
				actionError = 'access.err_generic';
			}
		} finally {
			busy = false;
			m.redraw();
		}
	}

	async function withdraw(requestId: string): Promise<void> {
		if (busy) return;
		busy = true;
		actionError = null;
		m.redraw();
		try {
			await withdrawAccess(requestId);
			confirming = false;
			await load();
		} catch (error) {
			if (isAlreadyDecided(error)) {
				confirming = false;
				await load();
			} else {
				captureException(error, { operation: 'accessRequest.withdraw' });
				actionError = 'access.withdraw_error';
			}
		} finally {
			busy = false;
			m.redraw();
		}
	}

	async function leaveAccount(): Promise<void> {
		const next = m.route.get();
		try {
			await signOut();
			m.route.set('/login', { next });
		} catch (error) {
			captureException(error, { operation: 'accessRequest.signOut' });
		}
	}

	function field(name: AccessField, label: string, error: string | undefined, opts: FieldOptions) {
		const id = `access-${name}`;

		return m('.access-request__field', [
			m('label.access-request__label', { for: id }, label),
			m(`${opts.multiline ? 'textarea' : 'input[type=text]'}.access-request__input`, {
				id,
				dir: 'auto',
				value: form[name],
				maxlength: opts.max,
				rows: opts.multiline ? 3 : undefined,
				autocomplete: opts.autocomplete,
				disabled: busy,
				'aria-invalid': error ? 'true' : undefined,
				'aria-describedby': error ? `${id}-error` : undefined,
				oninput: (e: Event) => {
					form[name] = (e.target as HTMLInputElement).value;
				},
			}),
			error ? m('p.access-request__error', { id: `${id}-error`, role: 'alert' }, t(error)) : null,
		]);
	}

	function errorLine(): m.Children {
		return actionError ? m('p.access-request__error', { role: 'alert' }, t(actionError)) : null;
	}

	function schoolLine(name: string | undefined): m.Children {
		return name ? m('p.access-request__school', t('access.for_school', { school: name })) : null;
	}

	function declinedNote(request: AccessStatusRow): m.Children {
		return m('.access-request__note', [
			m('p.access-request__chip', t('access.declined')),
			m('p', t('access.declined_text')),
			request.declineReason
				? m('p', { dir: 'auto' }, t('access.declined_reason', { reason: request.declineReason }))
				: null,
		]);
	}

	function formView(current: AccessStatus, declined: AccessStatusRow | null): m.Children {
		const errors = touched ? accessFormErrors(form, schoolId) : {};

		return [
			declined ? declinedNote(declined) : null,
			m(
				'form.access-request__form',
				{
					novalidate: true,
					'aria-busy': busy ? 'true' : undefined,
					onsubmit: (e: Event) => {
						e.preventDefault();
						void submit();
					},
				},
				[
					schoolLine(school.kind === 'found' ? school.name : undefined),
					m('p.access-request__hint', t(schoolId ? 'access.to_school' : 'access.to_admin')),
					schoolId && current.approved
						? m('p.access-request__hint', t('access.another_school'))
						: null,
					field('fullName', t('access.full_name'), errors.fullName, {
						max: AGORA_ACCESS.MAX_NAME_LENGTH,
						autocomplete: 'name',
					}),
					schoolId
						? null
						: [
								field('schoolNameText', t('access.school_name'), errors.schoolNameText, {
									max: AGORA_ACCESS.MAX_SCHOOL_TEXT_LENGTH,
								}),
								field('city', t('access.city'), errors.city, {
									max: AGORA_ACCESS.MAX_CITY_LENGTH,
								}),
							],
					field('note', t('access.note'), errors.note, {
						max: AGORA_ACCESS.MAX_NOTE_LENGTH,
						multiline: true,
					}),
					errorLine(),
					m(
						'button.btn.btn--primary',
						{ type: 'submit', disabled: busy },
						t(busy ? 'access.submitting' : 'access.submit'),
					),
				],
			),
		];
	}

	function withdrawControls(requestId: string): m.Children {
		if (!confirming) {
			return m(
				'button.btn.btn--tertiary',
				{
					type: 'button',
					'data-action': 'withdraw',
					onclick: () => {
						confirming = true;
					},
				},
				t('access.withdraw'),
			);
		}

		return m('[role=group]', { 'aria-label': t('access.withdraw_confirm') }, [
			m('p', t('access.withdraw_confirm')),
			m('.access-request__actions', [
				m(
					'button.btn.btn--secondary',
					{
						type: 'button',
						'data-action': 'withdraw-yes',
						disabled: busy,
						onclick: () => void withdraw(requestId),
					},
					t('access.withdraw_yes'),
				),
				m(
					'button.btn.btn--tertiary',
					{
						type: 'button',
						disabled: busy,
						onclick: () => {
							confirming = false;
							actionError = null;
						},
					},
					t('access.withdraw_no'),
				),
			]),
		]);
	}

	function pendingView(request: AccessStatusRow): m.Children {
		return m('.access-request__note', [
			m('p.access-request__chip', { role: 'status' }, t('access.pending')),
			schoolLine(request.schoolName),
			m('p', t('access.pending_text')),
			withdrawControls(request.requestId),
			errorLine(),
		]);
	}

	function unknownSchoolView(current: AccessStatus): m.Children {
		return m('.access-request__note', [
			m('p', { role: 'alert' }, t('access.err_unknown_school')),
			current.approved || current.isAdmin
				? null
				: m(
						m.route.Link,
						{ class: 'btn btn--secondary', href: ACCESS_REQUEST_PATH },
						t('access.without_link'),
					),
		]);
	}

	function failedView(): m.Children {
		return m('.access-request__note', [
			m('p', { role: 'alert' }, t('access.status_error')),
			m(
				'button.btn.btn--secondary',
				{ type: 'button', onclick: () => void load() },
				t('plan.error.retry'),
			),
		]);
	}

	function body(current: AccessStatus): m.Children {
		const screen = accessScreenOf(current, school, schoolId);
		if (screen.kind === 'unknown_school') return unknownSchoolView(current);
		if (screen.kind === 'pending') return pendingView(screen.request);

		return screen.kind === 'form' ? formView(current, screen.declined) : null;
	}

	return {
		oninit() {
			setFollowLessonLanguage(false);
			form.fullName = getUserState().user?.displayName ?? '';
			start();
		},

		onbeforeupdate() {
			// The same screen with another address ("Request without a link"): start over.
			if (schoolParam() !== schoolId && m.route.get()?.startsWith(ACCESS_REQUEST_PATH)) start();
		},

		view() {
			if (!status && !statusFailed) return m(SplashLoader);
			const user = getUserState().user;
			const account = user?.email || user?.displayName || '';

			return m('main.door.access-request', [
				m('header.door__header', m(BrandLogo, { size: 48, className: 'door__logo' })),
				m('h1.door__title', t('access.title')),
				status ? body(status) : failedView(),
				m('.door__alt', [
					account ? m('p', { dir: 'auto' }, t('teacher.account', { name: account })) : null,
					m('.access-request__actions', [
						m(
							m.route.Link,
							{ class: 'btn btn--tertiary', href: TEACHER_HOME_PATH },
							t('teacher.back.to', { name: t('teacher.home.title') }),
						),
						m(
							'button.btn.btn--tertiary',
							{ type: 'button', onclick: () => void leaveAccount() },
							t('teacher.signout'),
						),
					]),
				]),
			]);
		},
	};
}
