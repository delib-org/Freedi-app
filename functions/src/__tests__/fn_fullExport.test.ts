import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import type { Firestore } from 'firebase-admin/firestore';

let mockDb: unknown = {};
jest.mock('../index', () => ({ db: {} }));
jest.mock('../db', () => ({
	get db() {
		return mockDb;
	},
}));
jest.mock('../utils/errorHandling', () => ({ logError: jest.fn() }));

import { applyFullExport } from '../fn_fullExport';
import { createFakeFirestore } from '../privacyExport/__tests__/fakeFirestore';

const MAIN = { statementId: 'q', statementType: 'question', creatorId: 'owner', parentId: 'top' };

function child(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		statementId: id,
		parentId: 'q',
		topParentId: 'q',
		statementType: 'option',
		statement: `text ${id}`,
		createdAt: 1,
		lastUpdate: 1,
		consensus: 0,
		...extra,
	};
}

interface FakeOptions {
	children: Record<string, unknown>[];
	subscriptionRole?: string;
}

/** The question, whatever sits beneath it, and one optional subscription. */
function fakeFirestore({ children, subscriptionRole }: FakeOptions): Firestore {
	const statements = createFakeFirestore({ statements: [MAIN, ...children] });

	// The admin check reads the shared db, the export the one it is given.
	const firestore = {
		collection: (name: string) =>
			name === 'statements'
				? statements.collection(name)
				: {
						doc: () => ({
							get: async () => ({
								exists: subscriptionRole !== undefined,
								data: () => ({ role: subscriptionRole }),
							}),
						}),
					},
	} as unknown as Firestore;
	mockDb = firestore;

	return firestore;
}

describe('applyFullExport', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('rejects unauthenticated callers', async () => {
		await expect(
			applyFullExport(fakeFirestore({ children: [] }), undefined, { statementId: 'q' }),
		).rejects.toMatchObject({ code: 'unauthenticated' });
	});

	it('rejects a user who is neither creator nor admin', async () => {
		await expect(
			applyFullExport(fakeFirestore({ children: [] }), 'stranger', { statementId: 'q' }),
		).rejects.toMatchObject({ code: 'permission-denied' });
		await expect(
			applyFullExport(fakeFirestore({ children: [], subscriptionRole: 'member' }), 'stranger', {
				statementId: 'q',
			}),
		).rejects.toMatchObject({ code: 'permission-denied' });
	});

	it('includes hidden children flagged with hide: true', async () => {
		const result = await applyFullExport(
			fakeFirestore({ children: [child('a'), child('b', { hide: true })] }),
			'owner',
			{ statementId: 'q' },
		);

		expect(result.subStatements.map((s) => s.statementId)).toEqual(['a', 'b']);
		expect(result.subStatements[1].hide).toBe(true);
		expect(result.meta).toMatchObject({ total: 2, hiddenCount: 1, skippedEmptyThemes: 0 });
	});

	it('lets a subscription admin export', async () => {
		const result = await applyFullExport(
			fakeFirestore({ children: [child('a')], subscriptionRole: 'admin' }),
			'helper',
			{ statementId: 'q' },
		);

		expect(result.meta.total).toBe(1);
	});

	it('skips and counts empty themes but keeps themes that hold ideas', async () => {
		const result = await applyFullExport(
			fakeFirestore({
				children: [
					child('empty', { isCluster: true, derivedByPipeline: 'topic-cluster' }),
					child('full', {
						isCluster: true,
						derivedByPipeline: 'topic-cluster',
						integratedOptions: ['a'],
					}),
					child('a'),
				],
			}),
			'owner',
			{ statementId: 'q' },
		);

		expect(result.subStatements.map((s) => s.statementId)).toEqual(['full', 'a']);
		expect(result.meta.skippedEmptyThemes).toBe(1);
	});

	it('excludes paragraph and document rows', async () => {
		const result = await applyFullExport(
			fakeFirestore({
				children: [
					child('p', { statementType: 'paragraph' }),
					child('d', { statementType: 'document' }),
					child('a'),
				],
			}),
			'owner',
			{ statementId: 'q' },
		);

		expect(result.subStatements.map((s) => s.statementId)).toEqual(['a']);
	});

	it('pages past 500 children and returns all of them', async () => {
		const many = Array.from({ length: 1203 }, (_, i) => child(`c${i}`));
		const result = await applyFullExport(fakeFirestore({ children: many }), 'owner', {
			statementId: 'q',
		});

		expect(result.subStatements).toHaveLength(1203);
		expect(result.meta.total).toBe(1203);
	});

	describe('question → sub-questions → answers', () => {
		const votes = {
			agreement: 0.5972,
			sumEvaluations: 3,
			sumSquaredEvaluations: 3,
			numberOfEvaluators: 4,
			numberOfProEvaluators: 3,
			numberOfConEvaluators: 0,
		};
		const answers = Array.from({ length: 7 }, (_, i) =>
			child(`a${i}`, { parentId: 'sub1', evaluation: votes }),
		);
		const tree = [
			child('sub1', {
				statementType: 'question',
				// The cached top five: what the old export stopped at.
				results: answers.slice(0, 5),
			}),
			child('sub2', { statementType: 'question', hide: true }),
			...answers,
			child('hiddenAnswer', { parentId: 'sub1', hide: true }),
			child('underHidden', { parentId: 'sub2' }),
			child('deepQuestion', { parentId: 'a0', statementType: 'question' }),
			child('deepAnswer', { parentId: 'deepQuestion' }),
			child('chat', { parentId: 'a1', statementType: 'statement' }),
			child('elsewhere', { parentId: 'another-question' }),
		];

		it('returns every answer at every level, hidden ones and their questions included', async () => {
			const result = await applyFullExport(fakeFirestore({ children: tree }), 'owner', {
				statementId: 'q',
			});
			const ids = result.subStatements.map((s) => s.statementId);

			expect([...ids].sort()).toEqual(
				[
					...['sub1', 'sub2', 'hiddenAnswer', 'underHidden', 'deepQuestion', 'deepAnswer'],
					...answers.map((a) => String(a.statementId)),
				].sort(),
			);
			expect(new Set(ids).size).toBe(ids.length);
			expect(result.meta).toMatchObject({ total: 13, hiddenCount: 2, questionCount: 4 });
		});

		it('gives each answer its own statistics and the stored consensus', async () => {
			const result = await applyFullExport(fakeFirestore({ children: tree }), 'owner', {
				statementId: 'q',
			});
			const answer = result.subStatements.find((s) => s.statementId === 'a6');

			expect(answer).toMatchObject({
				parentId: 'sub1',
				consensus: 0.5972,
				numberOfEvaluators: 4,
				averageEvaluation: 0.75,
				numberOfProEvaluators: 3,
				numberOfConEvaluators: 0,
			});
			expect(answer?.standardDeviation).toBeCloseTo(Math.sqrt(0.75 - 0.75 ** 2), 10);
		});

		it('stops when questions point at each other', async () => {
			const loop = [
				child('x', { statementType: 'question' }),
				child('y', { parentId: 'x', statementType: 'question' }),
				{ ...child('x'), parentId: 'y', statementType: 'question' },
			];
			const result = await applyFullExport(fakeFirestore({ children: loop }), 'owner', {
				statementId: 'q',
			});

			expect(result.subStatements.map((s) => s.statementId)).toEqual(['x', 'y']);
		});
	});
});
