import { AGORA_ACCESS, Collections } from '@freedi/shared-types';
import type {
	AccessStatusRow,
	RequestAccessRequest,
	RequestAccessResponse,
} from '@freedi/shared-types';
import { db, doc, functions, getDoc, httpsCallable } from './firebase';
import { captureException } from './sentry';

/**
 * A teacher's access request (docs/ia/join-class-teacher-signup.md): the calls to
 * `agoraRequestAccess` and the pure rules of which screen to show. The server is
 * the gate; this only decides what the teacher sees.
 */

/** The server's own lower bound on a name. */
const MIN_NAME_LENGTH = 2;
const MAX_SCHOOL_ID_LENGTH = 128;

type StatusResponse = Extract<RequestAccessResponse, { action: 'status' }>;
export type AccessStatus = Pick<StatusResponse, 'approved' | 'isAdmin' | 'requests'>;

/** The school of the link. `unread` = the read failed; the server still answers on submit. */
export type LinkedSchool =
	| { kind: 'none' }
	| { kind: 'unknown' }
	| { kind: 'unread' }
	| { kind: 'found'; name: string; attached: boolean };

export type AccessScreen =
	| { kind: 'unknown_school' }
	| { kind: 'already_in' }
	| { kind: 'pending'; request: AccessStatusRow }
	| { kind: 'form'; declined: AccessStatusRow | null };

/** Which screen the teacher gets: spec section 6, first match wins. */
export function accessScreenOf(
	status: AccessStatus,
	school: LinkedSchool,
	schoolId: string | undefined,
): AccessScreen {
	if (school.kind === 'unknown') return { kind: 'unknown_school' };
	// Approval is per person, attachment per school: with a link, only this school counts.
	const alreadyIn = schoolId
		? school.kind === 'found' && school.attached
		: status.approved || status.isAdmin;
	if (alreadyIn) return { kind: 'already_in' };

	const mine = status.requests.filter(
		(row) => row.role === 'teacher' && (!schoolId || row.schoolId === schoolId),
	);
	const pending = mine.find((row) => row.status === 'pending');
	if (pending) return { kind: 'pending', request: pending };

	// Newest first: a decline is the answer only while nothing newer replaced it.
	return { kind: 'form', declined: mine[0]?.status === 'declined' ? mine[0] : null };
}

export interface AccessForm {
	fullName: string;
	schoolNameText: string;
	city: string;
	note: string;
}

export type AccessField = keyof AccessForm;
export type AccessFormErrors = Partial<Record<AccessField, string>>;

/** The i18n key of what is wrong, field by field. The school's name and city only without a link. */
export function accessFormErrors(form: AccessForm, schoolId: string | undefined): AccessFormErrors {
	const errors: AccessFormErrors = {};
	const check = (field: AccessField, min: number, max: number, missing: string): void => {
		const { length } = form[field].trim();
		if (length < min) errors[field] = missing;
		else if (length > max) errors[field] = 'access.err_too_long';
	};
	check('fullName', MIN_NAME_LENGTH, AGORA_ACCESS.MAX_NAME_LENGTH, 'access.err_name');
	if (!schoolId) {
		check('schoolNameText', 1, AGORA_ACCESS.MAX_SCHOOL_TEXT_LENGTH, 'access.err_school');
		check('city', 1, AGORA_ACCESS.MAX_CITY_LENGTH, 'access.err_city');
	}
	check('note', 0, AGORA_ACCESS.MAX_NOTE_LENGTH, '');

	return errors;
}

export function submitPayload(
	form: AccessForm,
	schoolId: string | undefined,
): Extract<RequestAccessRequest, { action: 'submit' }> {
	const note = form.note.trim();

	return {
		action: 'submit',
		role: 'teacher',
		fullName: form.fullName.trim(),
		...(schoolId
			? { schoolId }
			: { schoolNameText: form.schoolNameText.trim(), city: form.city.trim() }),
		...(note ? { note } : {}),
	};
}

function codeOf(error: unknown): string {
	const code = (error as { code?: unknown } | null)?.code;

	return typeof code === 'string' ? code.replace(/^functions\//, '') : '';
}

export type SubmitFailure = 'unknown_school' | 'already_in' | 'limit' | 'failed';

const SUBMIT_FAILURES: Record<string, SubmitFailure> = {
	'not-found': 'unknown_school',
	'already-exists': 'already_in',
	'failed-precondition': 'already_in',
	'resource-exhausted': 'limit',
};

export function submitFailureOf(error: unknown): SubmitFailure {
	return SUBMIT_FAILURES[codeOf(error)] ?? 'failed';
}

/** A withdraw refused because the request was decided meanwhile: read the status again. */
export function isAlreadyDecided(error: unknown): boolean {
	return codeOf(error) === 'failed-precondition';
}

async function callAccess(payload: RequestAccessRequest): Promise<RequestAccessResponse> {
	const run = httpsCallable<RequestAccessRequest, RequestAccessResponse>(
		functions,
		'agoraRequestAccess',
	);

	return (await run(payload)).data;
}

/** Where the signed-in teacher stands. The server also claims their email invitations here. */
export async function loadAccessStatus(): Promise<AccessStatus> {
	const response = await callAccess({ action: 'status' });
	if (response.action !== 'status') throw new Error('Unexpected access response');

	return response;
}

export async function submitAccess(form: AccessForm, schoolId: string | undefined): Promise<void> {
	await callAccess(submitPayload(form, schoolId));
}

export async function withdrawAccess(requestId: string): Promise<void> {
	await callAccess({ action: 'withdraw', requestId });
}

/** The linked school as this teacher may know it. Never throws. */
export async function loadLinkedSchool(
	schoolId: string | undefined,
	uid: string,
): Promise<LinkedSchool> {
	if (!schoolId) return { kind: 'none' };
	if (schoolId.includes('/') || schoolId.length > MAX_SCHOOL_ID_LENGTH) return { kind: 'unknown' };
	try {
		const snap = await getDoc(doc(db, Collections.agoraSchools, schoolId));
		const data = snap.data() as
			| { name?: unknown; status?: unknown; teacherMap?: Record<string, unknown> }
			| undefined;
		if (!data || data.status !== 'active') return { kind: 'unknown' };

		return {
			kind: 'found',
			name: typeof data.name === 'string' ? data.name : '',
			attached: data.teacherMap?.[uid] === true,
		};
	} catch (error) {
		captureException(error, { operation: 'teacherAccess.loadLinkedSchool', schoolId });

		return { kind: 'unread' };
	}
}

let claimedFor: string | null = null;

/**
 * Attach an invited teacher to their school, once per sign-in, in the background:
 * the status call claims pending email invitations on the server. Never throws and
 * never holds up the screen; a failure is tried again the next time home opens.
 */
export async function claimInvitations(uid: string): Promise<void> {
	if (claimedFor === uid) return;
	claimedFor = uid;
	try {
		await loadAccessStatus();
	} catch (error) {
		if (claimedFor === uid) claimedFor = null;
		captureException(error, { operation: 'teacherAccess.claimInvitations' });
	}
}
