import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { FakeFirestore } from '../../classroom/__tests__/fakeFirestore';
import { formatStripReport, stripClassCreatorEmail, stripPatch } from '../stripClassCreatorEmail';
import type { Statement } from '@freedi/shared-types';

// The shared jest.setup mock of firebase-admin/firestore has no FieldPath; the fake ignores
// the document-id prefix filter (the field query finds the homes instead).
jest.mock('firebase-admin/firestore', () => ({
	FieldPath: { documentId: () => '__name__' },
	FieldValue: { delete: () => ({ _delete: true }) },
}));

const EMAIL = 'teacher@school.example';
const PHOTO = 'https://lh3.example/photo.jpg';
const ME = { uid: 't', displayName: 'Tal', email: EMAIL, photoURL: PHOTO, isAnonymous: false };
const NO_PAUSE = { sleep: async () => undefined, pauseMs: 0 };

function seedWorld(fake: FakeFirestore): void {
	fake.seed('statements/jcTeacher_t', {
		statementId: 'jcTeacher_t',
		parentId: 'top',
		topParentId: 'jcTeacher_t',
		statementSettings: { classHome: { kind: 'teacher', uid: 't' } },
		creator: ME,
	});
	// A lesson under the home, with its question and a student's proposal.
	fake.seed('statements/L', {
		statementId: 'L',
		parentId: 'jcTeacher_t',
		topParentId: 'jcTeacher_t',
		parents: ['jcTeacher_t'],
		statementSettings: { lessonPlan: { steps: ['waiting'], stepIndex: 0 } },
		creator: ME,
	});
	fake.seed('statements/Q', {
		statementId: 'Q',
		parentId: 'L',
		topParentId: 'jcTeacher_t',
		parents: ['jcTeacher_t', 'L'],
		creator: ME,
	});
	fake.seed('statements/P', {
		statementId: 'P',
		parentId: 'Q',
		topParentId: 'jcTeacher_t',
		parents: ['jcTeacher_t', 'L', 'Q'],
		creator: { uid: 's1', displayName: 'Noa', photoURL: null, isAnonymous: true },
	});
	// An old top-level lesson, never moved.
	fake.seed('statements/OLD', {
		statementId: 'OLD',
		parentId: 'top',
		topParentId: 'OLD',
		parents: [],
		statementSettings: { lessonPlan: { steps: ['waiting'], stepIndex: 1 } },
		creator: ME,
	});
	fake.seed('statements/OLDQ', {
		statementId: 'OLDQ',
		parentId: 'OLD',
		topParentId: 'OLD',
		parents: ['OLD'],
		creator: ME,
	});
	// Not Class: another app's statement by the same account. Must stay as it is.
	fake.seed('statements/OTHER', {
		statementId: 'OTHER',
		parentId: 'top',
		topParentId: 'OTHER',
		parents: [],
		creator: ME,
	});
}

describe('stripPatch', () => {
	it('asks for the email key to go, and the photo only on request', () => {
		const statement = { creator: ME } as unknown as Statement;
		expect(Object.keys(stripPatch(statement, false)?.patch ?? {})).toEqual(['creator.email']);
		expect(Object.keys(stripPatch(statement, true)?.patch ?? {})).toEqual([
			'creator.email',
			'creator.photoURL',
		]);
	});

	it('leaves a statement without the key, or without a creator, alone', () => {
		expect(
			stripPatch({ creator: { uid: 'x', displayName: '' } } as unknown as Statement, false),
		).toBeNull();
		expect(stripPatch({} as unknown as Statement, true)).toBeNull();
	});
});

describe('stripClassCreatorEmail', () => {
	let fake: FakeFirestore;

	beforeEach(() => {
		fake = new FakeFirestore();
		seedWorld(fake);
	});

	it('dry run: reports the Class statements that carry an email and writes nothing', async () => {
		const before = JSON.stringify([...fake.docs]);
		const report = await stripClassCreatorEmail(fake.asFirestore(), {
			execute: false,
			...NO_PAUSE,
		});

		expect(JSON.stringify([...fake.docs])).toBe(before);
		expect(report.updated).toBe(0);
		expect(report.findings.map((f) => f.statementId).sort()).toEqual(
			['L', 'OLD', 'OLDQ', 'Q', 'jcTeacher_t'].sort(),
		);
		expect(report.withEmail).toBe(5);
		expect(formatStripReport(report)).not.toContain(EMAIL);
	});

	it('execute: removes creator.email from homes, lessons and everything under them', async () => {
		const report = await stripClassCreatorEmail(fake.asFirestore(), { execute: true, ...NO_PAUSE });

		expect(report.updated).toBe(5);
		for (const id of ['jcTeacher_t', 'L', 'Q', 'OLD', 'OLDQ']) {
			const creator = fake.read(`statements/${id}`)?.creator as Record<string, unknown>;
			expect(creator).not.toHaveProperty('email');
			expect(creator).toMatchObject({ uid: 't', displayName: 'Tal', photoURL: PHOTO });
		}
	});

	it("execute: leaves a statement outside Class and the students' statements untouched", async () => {
		await stripClassCreatorEmail(fake.asFirestore(), { execute: true, ...NO_PAUSE });

		expect((fake.read('statements/OTHER')?.creator as Record<string, unknown>).email).toBe(EMAIL);
		expect(fake.read('statements/P')?.creator).toEqual({
			uid: 's1',
			displayName: 'Noa',
			photoURL: null,
			isAnonymous: true,
		});
	});

	it('does not touch lastUpdate or any other field', async () => {
		fake.seed('statements/Q', { ...fake.read('statements/Q'), lastUpdate: 42, statement: 'Why?' });
		await stripClassCreatorEmail(fake.asFirestore(), { execute: true, ...NO_PAUSE });

		expect(fake.read('statements/Q')).toMatchObject({ lastUpdate: 42, statement: 'Why?' });
	});

	it('includePhoto also nulls a non-null creator.photoURL', async () => {
		await stripClassCreatorEmail(fake.asFirestore(), {
			execute: true,
			includePhoto: true,
			...NO_PAUSE,
		});

		expect((fake.read('statements/L')?.creator as Record<string, unknown>).photoURL).toBeNull();
	});

	it('is idempotent: a second run finds nothing', async () => {
		await stripClassCreatorEmail(fake.asFirestore(), { execute: true, ...NO_PAUSE });
		const again = await stripClassCreatorEmail(fake.asFirestore(), { execute: true, ...NO_PAUSE });

		expect(again.findings).toEqual([]);
		expect(again.updated).toBe(0);
	});

	it('writes in batches and pauses between them', async () => {
		const pauses: number[] = [];
		await stripClassCreatorEmail(fake.asFirestore(), {
			execute: true,
			batchSize: 2,
			pauseMs: 7,
			sleep: async (ms) => {
				pauses.push(ms);
			},
		});

		expect(pauses).toEqual([7, 7]);
	});
});
