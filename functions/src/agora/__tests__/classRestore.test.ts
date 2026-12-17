import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { AgoraClass } from '@freedi/shared-types';

type Doc = Record<string, unknown>;
interface Ref {
	path: string;
}
const docs = new Map<string, Doc>();
let transactions = 0;

/** A tiny in-memory Firestore: transactions read the stored doc and apply updates to it. */
function applyUpdate(path: string, data: Doc): void {
	const current = { ...(docs.get(path) ?? {}) };
	for (const [key, value] of Object.entries(data)) {
		const inc = (value as { increment?: number } | null)?.increment;
		current[key] = typeof inc === 'number' ? Number(current[key] ?? 0) + inc : value;
	}
	docs.set(path, current);
}

jest.mock('../../db', () => ({
	db: {
		collection: (name: string) => ({
			doc: (id: string): Ref => ({ path: `${name}/${id}` }),
		}),
		runTransaction: async (
			run: (tx: {
				get: (ref: Ref) => Promise<{ data: () => Doc | undefined }>;
				update: (ref: Ref, data: Doc) => void;
			}) => Promise<void>,
		) => {
			transactions += 1;
			const writes: { path: string; data: Doc }[] = [];
			await run({
				get: async (ref) => ({ data: () => docs.get(ref.path) }),
				update: (ref, data) => writes.push({ path: ref.path, data }),
			});
			// a transaction that throws writes nothing
			for (const write of writes) applyUpdate(write.path, write.data);
		},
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

import { archiveClass, restoreClass } from '../classes';

function classOf(status: AgoraClass['status']): AgoraClass {
	return {
		classId: 'c1',
		schoolId: 's1',
		name: 'ט3',
		teacherIds: ['t1'],
		teacherMap: { t1: true },
		classCode: '123456',
		memberCount: 0,
		status,
		createdBy: 't1',
		createdAt: 1,
		lastUpdate: 1,
	};
}

function seed(
	classStatus: AgoraClass['status'],
	schoolStatus: string | null,
	classCount = 2,
): void {
	docs.set('agoraClasses/c1', { ...classOf(classStatus) });
	if (schoolStatus)
		docs.set('agoraSchools/s1', { schoolId: 's1', status: schoolStatus, classCount });
}

describe('restoreClass (what the teacher\'s "restore" calls)', () => {
	beforeEach(() => {
		docs.clear();
		transactions = 0;
	});

	it('makes an archived class active and gives it back its seat in the school count', async () => {
		seed('archived', 'active');
		await restoreClass(classOf('archived'));
		expect(docs.get('agoraClasses/c1')?.status).toBe('active');
		expect(docs.get('agoraSchools/s1')?.classCount).toBe(3);
	});

	it('counts the seat once when restore is called twice with the same stale class', async () => {
		seed('archived', 'active');
		const stale = classOf('archived');
		await restoreClass(stale);
		await restoreClass(stale);
		expect(transactions).toBe(2);
		expect(docs.get('agoraClasses/c1')?.status).toBe('active');
		expect(docs.get('agoraSchools/s1')?.classCount).toBe(3);
	});

	it('does nothing to a class that is already active', async () => {
		seed('active', 'active');
		await restoreClass(classOf('active'));
		expect(docs.get('agoraSchools/s1')?.classCount).toBe(2);
	});

	it('refuses while the school is archived, and writes nothing', async () => {
		seed('archived', 'archived');
		await expect(restoreClass(classOf('archived'))).rejects.toThrow(/School not found or archived/);
		expect(docs.get('agoraClasses/c1')?.status).toBe('archived');
		expect(docs.get('agoraSchools/s1')?.classCount).toBe(2);
	});

	it('refuses when the school is gone', async () => {
		seed('archived', null);
		await expect(restoreClass(classOf('archived'))).rejects.toThrow(/School not found or archived/);
	});

	it('refuses a class that no longer exists', async () => {
		await expect(restoreClass(classOf('archived'))).rejects.toThrow(/Class not found/);
	});

	it('archive then restore leaves the count where it was', async () => {
		seed('active', 'active');
		await archiveClass(classOf('active'));
		expect(docs.get('agoraSchools/s1')?.classCount).toBe(1);
		await restoreClass(classOf('archived'));
		expect(docs.get('agoraSchools/s1')?.classCount).toBe(2);
	});
});
