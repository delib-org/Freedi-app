import { describe, it, expect, jest, beforeEach } from '@jest/globals';

/**
 * agoraAdminOpenClass over the in-memory Firestore: an admin opens a class,
 * teaches it, joins and leaves existing ones, and a teacher's email that has
 * no account never blocks the class.
 */

jest.mock('../../db', () => ({
	db: jest.requireActual<typeof import('./helpers/fakeFirestore')>('./helpers/fakeFirestore')
		.fakeDb,
}));
jest.mock('firebase-admin/firestore', () => ({
	FieldValue:
		jest.requireActual<typeof import('./helpers/fakeFirestore')>('./helpers/fakeFirestore')
			.fakeFieldValue,
}));
jest.mock('firebase-functions/v2/https', () => ({
	onCall: (_options: unknown, handler: unknown) => handler,
	HttpsError: class HttpsError extends Error {
		code: string;
		constructor(code: string, message: string) {
			super(message);
			this.code = code;
		}
	},
}));
jest.mock('../../utils/httpAuth', () => ({
	isSystemAdmin: async (uid: string) =>
		jest
			.requireActual<typeof import('./helpers/fakeFirestore')>('./helpers/fakeFirestore')
			.store.get(`usersV2/${uid}`)?.systemAdmin === true,
}));
jest.mock('../../utils/errorHandling', () => ({ logError: jest.fn() }));
jest.mock('../joinCodes', () => ({ generateUniqueClassCode: async () => '123456' }));
jest.mock('../../classroom/classHome', () => ({ revokeClassHomeTeacher: jest.fn() }));

interface Account {
	uid: string;
	emailVerified: boolean;
	disabled: boolean;
	providerData: Array<{ providerId: string }>;
}
const mockGetUserByEmail = jest.fn<(email: string) => Promise<Account>>();
jest.mock('firebase-admin/auth', () => ({
	getAuth: () => ({ getUserByEmail: (email: string) => mockGetUserByEmail(email) }),
}));

import type { AgoraClass, OpenClassRequest, OpenClassResponse } from '@freedi/shared-types';
import { store } from './helpers/fakeFirestore';
import { agoraAdminOpenClass } from '../fn_agoraAdminOpenClass';

const ADMIN = 'admin';
const TEACHER = 'teacher-a';
const SCHOOL = 'school-a';
const UNKNOWN_EMAIL = 'new.teacher@school.org';

const handler = agoraAdminOpenClass as unknown as (request: {
	auth?: { uid: string };
	data: OpenClassRequest;
}) => Promise<OpenClassResponse>;
const call = (data: OpenClassRequest, uid = ADMIN): Promise<OpenClassResponse> =>
	handler({ auth: { uid }, data });
const classDoc = (classId: string): AgoraClass =>
	store.get(`agoraClasses/${classId}`) as unknown as AgoraClass;

function seedClass(teacherIds: string[], status = 'active'): void {
	store.set('agoraClasses/c1', {
		classId: 'c1',
		schoolId: SCHOOL,
		name: 'Class',
		teacherIds,
		teacherMap: Object.fromEntries(teacherIds.map((uid) => [uid, true])),
		status,
	});
}

const account = (extra: Partial<Account> = {}): Account => ({
	uid: 'class-only',
	emailVerified: true,
	disabled: false,
	providerData: [{ providerId: 'google.com' }],
	...extra,
});

describe('agoraAdminOpenClass', () => {
	beforeEach(() => {
		store.clear();
		store.set(`usersV2/${ADMIN}`, { email: 'admin@school.org', systemAdmin: true });
		store.set(`usersV2/${TEACHER}`, { email: 'a@school.org' });
		store.set(`agoraSchools/${SCHOOL}`, { schoolId: SCHOOL, status: 'active', classCount: 0 });
		mockGetUserByEmail.mockReset();
		mockGetUserByEmail.mockRejectedValue({ code: 'auth/user-not-found' });
	});

	const create = (extra: Partial<OpenClassRequest>): Promise<OpenClassResponse> =>
		call({ action: 'create', schoolId: SCHOOL, name: 'Class', ...extra });

	it('the admin teaches the class they open', async () => {
		const res = await create({ teachMyself: true });
		expect(res.adminTeaches).toBe(true);
		expect(classDoc(res.classId).teacherIds).toEqual([ADMIN]);
		expect(classDoc(res.classId).teacherMap).toEqual({ [ADMIN]: true });
	});

	it('beside a known teacher, or only the teacher when the admin opts out', async () => {
		const both = await create({ teachMyself: true, teacherEmail: ' A@school.org ' });
		expect(classDoc(both.classId).teacherIds).toEqual([TEACHER, ADMIN]);
		const alone = await create({ teacherEmail: 'a@school.org' });
		expect(alone.adminTeaches).toBe(false);
		expect(classDoc(alone.classId).teacherIds).toEqual([TEACHER]);
	});

	it('an email with no account still opens the class, for the admin', async () => {
		const res = await create({ teacherEmail: UNKNOWN_EMAIL });
		expect(res).toMatchObject({ classCode: '123456', teacherNotFound: true, adminTeaches: true });
		expect(classDoc(res.classId).teacherIds).toEqual([ADMIN]);
	});

	it('finds a teacher who only ever signed in to Class', async () => {
		mockGetUserByEmail.mockResolvedValue(account());
		const res = await create({ teacherEmail: UNKNOWN_EMAIL });
		expect(res.teacherNotFound).toBeUndefined();
		expect(classDoc(res.classId).teacherIds).toEqual(['class-only']);
	});

	it.each([
		['unverified', account({ emailVerified: false })],
		['not Google', account({ providerData: [{ providerId: 'password' }] })],
		['disabled', account({ disabled: true })],
	])('never trusts an account that is %s', async (_label, found) => {
		mockGetUserByEmail.mockResolvedValue(found);
		const res = await create({ teacherEmail: UNKNOWN_EMAIL });
		expect(classDoc(res.classId).teacherIds).toEqual([ADMIN]);
	});

	it('a failed account lookup is an error, not "no account"', async () => {
		mockGetUserByEmail.mockRejectedValue(new Error('network'));
		await expect(create({ teacherEmail: UNKNOWN_EMAIL })).rejects.toMatchObject({
			code: 'internal',
		});
	});

	it('joins an existing class, and leaves it while another teacher remains', async () => {
		seedClass([TEACHER]);
		store.set('agoraClassAggregates/c1', { classId: 'c1', teacherMap: { [TEACHER]: true } });
		await call({ action: 'teach', classId: 'c1' });
		expect(classDoc('c1').teacherIds).toEqual([TEACHER, ADMIN]);
		await call({ action: 'stopTeaching', classId: 'c1' });
		expect(classDoc('c1').teacherIds).toEqual([TEACHER]);
		expect(classDoc('c1').teacherMap).toEqual({ [TEACHER]: true });
	});

	it('refuses the last teacher leaving, and an archived class', async () => {
		seedClass([ADMIN]);
		await expect(call({ action: 'stopTeaching', classId: 'c1' })).rejects.toMatchObject({
			code: 'failed-precondition',
		});
		seedClass([TEACHER], 'archived');
		await expect(call({ action: 'teach', classId: 'c1' })).rejects.toMatchObject({
			code: 'failed-precondition',
		});
	});

	describe('archive and restore', () => {
		const school = (): { classCount: number } =>
			store.get(`agoraSchools/${SCHOOL}`) as unknown as { classCount: number };

		it('archives a class and gives back the seat, then restores it', async () => {
			store.set(`agoraSchools/${SCHOOL}`, { schoolId: SCHOOL, status: 'active', classCount: 1 });
			seedClass([TEACHER]);
			await call({ action: 'archive', classId: 'c1' });
			expect(classDoc('c1').status).toBe('archived');
			expect(school().classCount).toBe(0);
			await call({ action: 'restore', classId: 'c1' });
			expect(classDoc('c1').status).toBe('active');
			expect(school().classCount).toBe(1);
			expect(classDoc('c1').teacherIds).toEqual([TEACHER]);
		});

		it('a second archive or restore leaves classCount alone', async () => {
			store.set(`agoraSchools/${SCHOOL}`, { schoolId: SCHOOL, status: 'active', classCount: 1 });
			seedClass([TEACHER]);
			await call({ action: 'archive', classId: 'c1' });
			await call({ action: 'archive', classId: 'c1' });
			expect(school().classCount).toBe(0);
			await call({ action: 'restore', classId: 'c1' });
			await call({ action: 'restore', classId: 'c1' });
			expect(school().classCount).toBe(1);
		});

		it('a teacher removed while archived stays removed after restore, aggregate agreeing', async () => {
			store.set(`agoraSchools/${SCHOOL}`, { schoolId: SCHOOL, status: 'active', classCount: 1 });
			seedClass([TEACHER, ADMIN]);
			store.set('agoraClassAggregates/c1', {
				classId: 'c1',
				teacherMap: { [TEACHER]: true, [ADMIN]: true },
			});
			await call({ action: 'archive', classId: 'c1' });
			await call({ action: 'stopTeaching', classId: 'c1' });
			await call({ action: 'restore', classId: 'c1' });
			const restored = classDoc('c1');
			expect(restored.status).toBe('active');
			expect(restored.teacherIds).toEqual([TEACHER]);
			expect(restored.teacherMap).toEqual({ [TEACHER]: true });
			expect(
				(store.get('agoraClassAggregates/c1') as unknown as { teacherMap: Record<string, boolean> })
					.teacherMap,
			).toEqual({ [TEACHER]: true });
		});

		it('restoring an active class changes nothing', async () => {
			store.set(`agoraSchools/${SCHOOL}`, { schoolId: SCHOOL, status: 'active', classCount: 1 });
			seedClass([TEACHER]);
			await call({ action: 'restore', classId: 'c1' });
			expect(school().classCount).toBe(1);
		});

		it('will not restore a class into an archived school', async () => {
			store.set(`agoraSchools/${SCHOOL}`, { schoolId: SCHOOL, status: 'archived', classCount: 0 });
			seedClass([TEACHER], 'archived');
			await expect(call({ action: 'restore', classId: 'c1' })).rejects.toMatchObject({
				code: 'failed-precondition',
			});
			expect(classDoc('c1').status).toBe('archived');
		});

		it('is admin only', async () => {
			seedClass([TEACHER], 'archived');
			await expect(call({ action: 'restore', classId: 'c1' }, TEACHER)).rejects.toMatchObject({
				code: 'permission-denied',
			});
		});
	});

	it('is closed to anyone who is not a system admin', async () => {
		seedClass([ADMIN]);
		await expect(call({ action: 'teach', classId: 'c1' }, TEACHER)).rejects.toMatchObject({
			code: 'permission-denied',
		});
		expect(classDoc('c1').teacherIds).toEqual([ADMIN]);
	});
});
