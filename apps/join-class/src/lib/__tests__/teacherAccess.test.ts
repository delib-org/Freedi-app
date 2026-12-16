import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccessStatusRow } from '@freedi/shared-types';

const callable = vi.fn();
const getDoc = vi.fn();
vi.mock('../firebase', () => ({
	db: {},
	functions: {},
	doc: (...path: unknown[]) => path,
	getDoc: (ref: unknown) => getDoc(ref),
	httpsCallable: () => callable,
}));
vi.mock('../sentry', () => ({ captureException: vi.fn() }));

import {
	accessFormErrors,
	accessScreenOf,
	claimInvitations,
	loadLinkedSchool,
	submitFailureOf,
	submitPayload,
	type AccessForm,
	type AccessStatus,
} from '../teacherAccess';

function row(over: Partial<AccessStatusRow>): AccessStatusRow {
	return { requestId: 'r', role: 'teacher', status: 'pending', createdAt: 1, ...over };
}
const none: AccessStatus = { approved: false, isAdmin: false, requests: [] };
const open = { kind: 'found', name: 'A', attached: false } as const;

describe('accessScreenOf', () => {
	it('lets a teacher approved elsewhere ask for this school', () => {
		expect(accessScreenOf({ ...none, approved: true }, open, 's1').kind).toBe('form');
		expect(accessScreenOf({ ...none, approved: true }, { kind: 'none' }, undefined).kind).toBe(
			'already_in',
		);
		expect(accessScreenOf(none, { ...open, attached: true }, 's1').kind).toBe('already_in');
	});

	it("never shows another school's request or a coordinator request", () => {
		const status = {
			...none,
			requests: [row({ schoolId: 's2' }), row({ schoolId: 's1', role: 'supervisor' })],
		};
		expect(accessScreenOf(status, open, 's1')).toEqual({ kind: 'form', declined: null });
		expect(accessScreenOf(status, open, 's2').kind).toBe('pending');
	});

	it('shows a decline only while nothing newer replaced it', () => {
		const declined = row({ status: 'declined', schoolId: 's1' });
		expect(accessScreenOf({ ...none, requests: [declined] }, open, 's1')).toEqual({
			kind: 'form',
			declined,
		});
		const withdrawn = row({ status: 'withdrawn', schoolId: 's1' });
		expect(accessScreenOf({ ...none, requests: [withdrawn, declined] }, open, 's1')).toEqual({
			kind: 'form',
			declined: null,
		});
	});

	it('says an unknown school before anything else', () => {
		expect(accessScreenOf({ ...none, approved: true }, { kind: 'unknown' }, 's1').kind).toBe(
			'unknown_school',
		);
	});
});

describe('the form', () => {
	const form: AccessForm = { fullName: ' Dana ', schoolNameText: '', city: '', note: ' ' };

	it('asks for school and city only without a link', () => {
		expect(accessFormErrors(form, 's1')).toEqual({});
		expect(accessFormErrors(form, undefined)).toEqual({
			schoolNameText: 'access.err_school',
			city: 'access.err_city',
		});
		expect(accessFormErrors({ ...form, fullName: 'D' }, 's1').fullName).toBe('access.err_name');
	});

	it('sends trimmed values and nothing empty', () => {
		expect(submitPayload(form, 's1')).toEqual({
			action: 'submit',
			role: 'teacher',
			fullName: 'Dana',
			schoolId: 's1',
		});
	});

	it('maps refusals', () => {
		expect(submitFailureOf({ code: 'functions/not-found' })).toBe('unknown_school');
		expect(submitFailureOf({ code: 'functions/already-exists' })).toBe('already_in');
		expect(submitFailureOf(new Error('x'))).toBe('failed');
	});
});

describe('loadLinkedSchool', () => {
	it('reads the name and whether the teacher is attached', async () => {
		getDoc.mockResolvedValue({
			data: () => ({ name: 'Hadar', status: 'active', teacherMap: { u1: true } }),
		});
		expect(await loadLinkedSchool('s1', 'u1')).toEqual({
			kind: 'found',
			name: 'Hadar',
			attached: true,
		});
	});

	it('treats a closed school or a malformed id as unknown, a failed read as unread', async () => {
		getDoc.mockResolvedValue({ data: () => ({ name: 'Hadar', status: 'archived' }) });
		expect((await loadLinkedSchool('s1', 'u1')).kind).toBe('unknown');
		expect((await loadLinkedSchool('a/b', 'u1')).kind).toBe('unknown');
		getDoc.mockRejectedValue(new Error('offline'));
		expect((await loadLinkedSchool('s1', 'u1')).kind).toBe('unread');
	});
});

describe('claimInvitations', () => {
	beforeEach(() => callable.mockReset());

	it('never throws, tries again after a failure, then runs once', async () => {
		callable.mockRejectedValueOnce(new Error('offline'));
		await claimInvitations('u1');
		callable.mockResolvedValue({ data: { action: 'status', ...none } });
		await claimInvitations('u1');
		await claimInvitations('u1');
		expect(callable).toHaveBeenCalledTimes(2);
	});
});
