import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGenerate = jest.fn<() => Promise<{ response: { text: () => string } }>>();
jest.mock('../../config/gemini', () => ({
	GEMINI_MODEL: 'model',
	getGenAI: () => ({ getGenerativeModel: () => ({ generateContent: mockGenerate }) }),
}));
jest.mock('../../utils/errorHandling', () => ({ logError: jest.fn() }));

import type { Firestore } from 'firebase-admin/firestore';
import {
	BETA_PRIOR_VALIDITY,
	DialogicType,
	EvidenceRelation,
	EvidenceStatus,
	StatementType,
	type Statement,
} from '@freedi/shared-types';
import { fallbackVerdict, scoreArgument } from '../argumentScorer';
import { runResearchModeJob } from '../fn_onResearchModeJob';
import { argumentsBelow, scoreTree, type StoredVote } from '../scoreTree';

const WEIGHT = 4;

function argument(id: string, parentId: string, fields: Partial<Statement> = {}): Statement {
	return {
		statementId: id,
		parentId,
		statementType: StatementType.evidence,
		creatorId: 'author',
		statement: id,
		dialecticType: DialogicType.critique,
		researchValidity: BETA_PRIOR_VALIDITY,
		...fields,
	} as Statement;
}

function scored(
	id: string,
	parentId: string,
	kind: 'critique' | 'strengthen',
	force: number,
	severity: number,
): Statement {
	return argument(id, parentId, {
		dialecticType: kind as DialogicType,
		researchValidity: { ...BETA_PRIOR_VALIDITY, force, severity },
	});
}

function endorse(statementId: string, count: number): StoredVote[] {
	return Array.from({ length: count }, (_, index) => ({
		statementId,
		evaluatorId: `r${index}`,
		evaluation: 1,
		researchVote: true,
		source: 'sign',
	}));
}

const meanOf = (wordingId: string, tree: Statement[], votes: StoredVote[]): number =>
	scoreTree(wordingId, argumentsBelow(wordingId, tree), votes, WEIGHT).score.mean;

describe('scoreTree', () => {
	const tree = [
		scored('k1', 'A', 'critique', 0.8, 0.4),
		scored('s1', 'k1', 'strengthen', 0, 0.15),
		scored('k2', 'k1', 'critique', 0.7, 0.3),
		scored('k3', 'k2', 'critique', 0.8, 0.4),
	];
	const votes = [...endorse('k1', 3), ...endorse('k3', 2)];

	it('gives the agreed score for wording A of the ten-step scenario', () => {
		expect(Math.abs(meanOf('A', tree, votes) - 0.3)).toBeLessThan(0.01);
	});

	it("does not count the author's own vote or a vote the server did not write", () => {
		const own = { ...endorse('k1', 1)[0], evaluatorId: 'author' };
		const forged = { ...endorse('k1', 1)[0], researchVote: undefined };
		expect(meanOf('A', [tree[0]], [own, forged])).toBe(0.5);
	});

	it('never lets evaluations of the wording move corroboration', () => {
		const wanted = endorse('A', 5).map((vote) => ({ ...vote, researchVote: undefined }));
		const { score } = scoreTree('A', [], wanted, WEIGHT);
		expect(score.mean).toBe(0.5);
		expect(score.evaluation).toBeCloseTo(5 / 6);
	});

	it('counts only evaluations the Sign server wrote', () => {
		const direct = { ...endorse('A', 1)[0], source: undefined };
		expect(scoreTree('A', [], [direct], WEIGHT).score.evaluation).toBe(0);
	});

	it('uses the corrected direction, not the chosen one', () => {
		const corrected = { ...tree[0], relation: EvidenceRelation.corroborate } as Statement;
		expect(meanOf('A', [corrected], endorse('k1', 3))).toBeGreaterThan(0.5);
	});

	it('drops a deleted argument with everything under it', () => {
		const deleted = [{ ...tree[0], hide: true } as Statement, ...tree.slice(1)];
		expect(argumentsBelow('A', deleted)).toEqual([]);
	});

	it('ignores a statement the server did not mark, and a loop', () => {
		const unmarked = argument('x', 'A', { researchValidity: undefined });
		const loop = [argument('y', 'z'), argument('z', 'y')];
		expect(argumentsBelow('A', [unmarked, ...loop])).toEqual([]);
	});
});

describe('scoreArgument', () => {
	const input = {
		wordingText: 'w',
		parentText: 'p',
		argumentText: 'a',
		authorChoice: DialogicType.critique,
	};
	const answer = (value: unknown): void => {
		mockGenerate.mockResolvedValue({ response: { text: () => JSON.stringify(value) } });
	};

	it('keeps the numbers inside the model bounds', async () => {
		answer({ relation: 'falsify', confidence: 1, force: 5, severity: 5 });
		expect(await scoreArgument(input)).toMatchObject({ force: 0.9, severity: 0.5 });
	});

	it('corrects the direction only when confident', async () => {
		answer({ relation: 'corroborate', confidence: 0.9, force: 0.5, severity: 0.2 });
		expect((await scoreArgument(input)).relation).toBe('corroborate');
		answer({ relation: 'corroborate', confidence: 0.4, force: 0.5, severity: 0.2 });
		expect((await scoreArgument(input)).relation).toBe('falsify');
		answer({ relation: 'neutral', confidence: 1, force: 0.5, severity: 0.2 });
		expect((await scoreArgument(input)).relation).toBe('falsify');
	});

	it.each([{}, { confidence: 1, force: 'high', severity: 0.1 }])('rejects %p', async (value) => {
		answer(value);
		await expect(scoreArgument(input)).rejects.toThrow();
	});

	it('falls back to 0.5 and 0.25 in the chosen direction', () => {
		expect(fallbackVerdict(DialogicType.critique)).toMatchObject({
			force: 0.5,
			severity: 0.25,
			relation: 'falsify',
			source: 'fallback',
		});
	});
});

describe('runResearchModeJob', () => {
	const writes: Array<[string, Record<string, unknown>]> = [];
	let statements: Record<string, Record<string, unknown>>;

	const ref = (id: string) => ({
		id,
		get: async () => ({ exists: id in statements, data: () => statements[id], ref: ref(id) }),
		collection: () => ({ doc: () => ({ id: 'verdict' }) }),
	});
	const query = (): Record<string, unknown> => ({
		where: query,
		get: async () => ({ docs: [] }),
	});
	const update = (target: { id: string }, data: Record<string, unknown>): void => {
		writes.push([target.id, data]);
	};
	const transaction = {
		get: (target: { get: () => unknown }) => target.get(),
		update,
	};
	const db = {
		collection: () => ({ doc: ref, where: query }),
		batch: () => ({ set: update, update, commit: async () => undefined }),
		runTransaction: (run: (t: typeof transaction) => Promise<void>) => run(transaction),
	} as unknown as Firestore;

	const job = (kind: 'argument' | 'wording' | 'document', targetId: string) =>
		runResearchModeJob(db, { kind, targetId, requestedAt: 1, requestId: 'r' });

	beforeEach(() => {
		writes.length = 0;
		mockGenerate.mockReset();
		statements = {
			doc: { statementId: 'doc', parentId: 'top', signSettings: { researchMode: true } },
			p: { statementId: 'p', parentId: 'doc', statementType: 'paragraph', statement: 'Text' },
			k1: {
				...argument('k1', 'p'),
				evidenceStatus: EvidenceStatus.pending,
			},
		};
	});

	it.each(['argument', 'wording'] as const)(
		'writes nothing for a %s when the mode is off',
		async (kind) => {
			statements.doc.signSettings = { researchMode: false };
			await job(kind, kind === 'argument' ? 'k1' : 'p');
			expect(writes).toEqual([]);
			expect(mockGenerate).not.toHaveBeenCalled();
		},
	);

	it('never touches a Chat statement', async () => {
		statements.chat = { ...argument('chat', 'p'), researchValidity: undefined, sourceApp: 'chat' };
		await job('argument', 'chat');
		expect(writes).toEqual([]);
		expect(mockGenerate).not.toHaveBeenCalled();
	});

	it('marks an argument for re-scoring when the AI fails', async () => {
		mockGenerate.mockRejectedValue(new Error('down'));
		await job('argument', 'k1');
		expect(writes.find(([id]) => id === 'k1')?.[1]).toMatchObject({
			evidenceStatus: EvidenceStatus.fallback,
			'researchValidity.force': 0.5,
			'researchValidity.severity': 0.25,
		});
	});

	it('does not ask the AI again for a scored argument', async () => {
		statements.k1.evidenceStatus = EvidenceStatus.scored;
		await job('argument', 'k1');
		expect(mockGenerate).not.toHaveBeenCalled();
	});

	it('writes the same score once', async () => {
		await job('wording', 'p');
		expect(writes.map(([id]) => id)).toEqual(['p']);
		statements.p.researchScore = writes[0][1].researchScore;
		writes.length = 0;
		await job('wording', 'p');
		expect(writes).toEqual([]);
	});
});
