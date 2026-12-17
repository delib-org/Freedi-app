import { beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeDoc {
	id: string;
	data: () => Record<string, unknown>;
}
const state: { docs: Record<string, FakeDoc[]>; calls: unknown[] } = { docs: {}, calls: [] };

vi.mock('../firebase', () => ({
	db: {},
	functions: {},
	collection: (_db: unknown, name: string) => name,
	where: (field: string, op: string, value: unknown) => ({ field, op, value }),
	query: (name: string) => name,
	getDocs: async (name: string) => ({ docs: state.docs[name] ?? [] }),
	httpsCallable: (_fn: unknown, name: string) => async (payload: unknown) => {
		state.calls.push({ name, payload });

		return { data: { classId: 'new-class' } };
	},
}));

import {
	activeClassesOf,
	createSchoolClass,
	loadSchoolClasses,
	loadTeacherClasses,
	loadTeacherSchools,
	renameSchoolClass,
	setSchoolClassArchived,
} from '../teacherClasses';

const doc = (id: string, data: Record<string, unknown>): FakeDoc => ({ id, data: () => data });

describe('teacherClasses', () => {
	beforeEach(() => {
		state.calls = [];
		state.docs = {
			agoraClasses: [
				doc('c2', { name: 'ט2', schoolId: 's1', status: 'active' }),
				doc('c1', { name: 'ח1', schoolId: 's1', status: 'archived' }),
				doc('bad', { schoolId: 's1' }),
			],
			agoraSchools: [
				doc('s1', { name: 'Alon', status: 'active' }),
				doc('s0', { name: 'Old', status: 'archived' }),
			],
		};
	});

	it('reads every class with a name, archived ones marked, by name', async () => {
		const classes = await loadSchoolClasses('t1');
		expect(classes).toEqual([
			{ classId: 'c1', name: 'ח1', schoolId: 's1', archived: true },
			{ classId: 'c2', name: 'ט2', schoolId: 's1', archived: false },
		]);
		expect(activeClassesOf(classes)).toEqual([{ classId: 'c2', name: 'ט2' }]);
	});

	it('offers only active classes when a game starts', async () => {
		expect(await loadTeacherClasses('t1')).toEqual([{ classId: 'c2', name: 'ט2' }]);
	});

	it('reads only the active schools she is attached to', async () => {
		expect(await loadTeacherSchools('t1')).toEqual([{ schoolId: 's1', name: 'Alon' }]);
	});

	it('opens a class, naming the school only when one was chosen', async () => {
		expect(await createSchoolClass('ט3')).toBe('new-class');
		await createSchoolClass('ט4', 's2');
		expect(state.calls).toEqual([
			{ name: 'agoraTeacherClass', payload: { action: 'create', name: 'ט3' } },
			{ name: 'agoraTeacherClass', payload: { action: 'create', name: 'ט4', schoolId: 's2' } },
		]);
	});

	it('renames, archives and restores through the same callable', async () => {
		await renameSchoolClass('c2', 'ט2 חדש');
		await setSchoolClassArchived('c2', true);
		await setSchoolClassArchived('c2', false);
		expect(state.calls.map((c) => (c as { payload: unknown }).payload)).toEqual([
			{ action: 'rename', classId: 'c2', name: 'ט2 חדש' },
			{ action: 'archive', classId: 'c2' },
			{ action: 'restore', classId: 'c2' },
		]);
	});
});
