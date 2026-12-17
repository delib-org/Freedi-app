import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { AgoraClass } from '@freedi/shared-types';

type Doc = Record<string, unknown>;
const docs = new Map<string, Doc>();
const updates: { path: string; data: Doc }[] = [];
const commit = jest.fn(async () => undefined);

jest.mock('../../db', () => ({
	db: {
		collection: (name: string) => ({
			doc: (id: string) => ({
				path: `${name}/${id}`,
				get: async () => ({ data: () => docs.get(`${name}/${id}`) }),
			}),
		}),
		batch: () => ({
			update: (ref: { path: string }, data: Doc) => updates.push({ path: ref.path, data }),
			commit,
		}),
	},
}));
jest.mock('firebase-admin/firestore', () => ({
	FieldValue: {
		increment: (n: number) => ({ increment: n }),
		arrayUnion: jest.fn(),
		arrayRemove: jest.fn(),
		delete: jest.fn(),
	},
}));
jest.mock('../joinCodes', () => ({ generateUniqueClassCode: async () => '123456' }));

import { restoreClass } from '../classes';

function classOf(status: AgoraClass['status']): AgoraClass {
	return {
		classId: 'c1',
		schoolId: 's1',
		name: 'ט3',
		teacherIds: ['t1'],
		teacherMap: { t1: true },
		status,
	} as AgoraClass;
}

describe('restoreClass', () => {
	beforeEach(() => {
		docs.clear();
		updates.length = 0;
		commit.mockClear();
	});

	it('makes an archived class active and gives it back its seat in the school count', async () => {
		docs.set('agoraSchools/s1', { schoolId: 's1', status: 'active' });
		await restoreClass(classOf('archived'));
		expect(commit).toHaveBeenCalledTimes(1);
		const classUpdate = updates.find((u) => u.path === 'agoraClasses/c1');
		const schoolUpdate = updates.find((u) => u.path === 'agoraSchools/s1');
		expect(classUpdate?.data.status).toBe('active');
		expect(schoolUpdate?.data.classCount).toEqual({ increment: 1 });
	});

	it('does nothing to a class that is already active (a second press, a retry)', async () => {
		docs.set('agoraSchools/s1', { schoolId: 's1', status: 'active' });
		await restoreClass(classOf('active'));
		expect(commit).not.toHaveBeenCalled();
		expect(updates).toHaveLength(0);
	});

	it('refuses while the school is archived', async () => {
		docs.set('agoraSchools/s1', { schoolId: 's1', status: 'archived' });
		await expect(restoreClass(classOf('archived'))).rejects.toThrow(/School not found or archived/);
		expect(commit).not.toHaveBeenCalled();
	});

	it('refuses when the school is gone', async () => {
		await expect(restoreClass(classOf('archived'))).rejects.toThrow(/School not found or archived/);
	});
});
