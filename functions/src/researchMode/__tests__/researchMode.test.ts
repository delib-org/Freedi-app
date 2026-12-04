import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGenerate = jest.fn<() => Promise<{ response: { text: () => string } }>>();
jest.mock('../../config/gemini', () => ({
	GEMINI_MODEL: 'model',
	getGenAI: () => ({ getGenerativeModel: () => ({ generateContent: mockGenerate }) }),
}));
const mockFindSame = jest.fn<() => Promise<string[]>>();
jest.mock('../sameArguments', () => ({
	...jest.requireActual<typeof import('../sameArguments')>('../sameArguments'),
	findSame: mockFindSame,
}));
jest.mock('../../utils/errorHandling', () => ({ logError: jest.fn() }));

import type { Firestore } from 'firebase-admin/firestore';
import {
	BETA_PRIOR_VALIDITY,
	Collections,
	DialogicType,
	EvidenceRelation,
	EvidenceStatus,
	StatementType,
	UNTESTED_RESEARCH_SCORE,
	type Statement,
} from '@freedi/shared-types';
import {
	fallbackVerdict,
	countedRelation,
	countedRelation,
	scoreArgument,
} from '../argumentScorer';
import { finishJob, runResearchModeJob } from '../fn_onResearchModeJob';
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
		source: 'sign',
		isResearcher: true,
	}));
}

const meanOf = (wordingId: string, tree: Statement[], examinations: StoredVote[]): number =>
	scoreTree(wordingId, argumentsBelow(wordingId, tree), { evaluations: [], examinations }, WEIGHT)
		.score.mean;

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

	it("does not count the author's own vote", () => {
		const own = { ...endorse('k1', 1)[0], evaluatorId: 'author' };
		expect(meanOf('A', [tree[0]], [own])).toBe(0.5);
	});

	it('never lets evaluations of the wording move corroboration', () => {
		const evaluations = endorse('A', 5);
		const { score } = scoreTree('A', [], { evaluations, examinations: [] }, WEIGHT);
		expect(score.mean).toBe(0.5);
		expect(score.evaluation).toBeCloseTo(5 / 6);
	});

	it('starts an untested wording where shared-types says', () => {
		const { score } = scoreTree('A', [], { evaluations: [], examinations: [] }, WEIGHT);
		for (const [key, value] of Object.entries(UNTESTED_RESEARCH_SCORE)) {
			const actual = score[key as keyof typeof score];
			if (typeof value === 'number') expect(actual).toBeCloseTo(value, 6);
			else expect(actual).toBe(value);
		}
	});

	it('counts only evaluations cast in the mode by a real account', () => {
		const evaluations = [{ ...endorse('A', 1)[0], isResearcher: undefined }];
		expect(scoreTree('A', [], { evaluations, examinations: [] }, WEIGHT).score.evaluation).toBe(0);
	});

	it('counts only evaluations the Sign server wrote', () => {
		const direct = { ...endorse('A', 1)[0], source: undefined };
		expect(
			scoreTree('A', [], { evaluations: [direct], examinations: [] }, WEIGHT).score.evaluation,
		).toBe(0);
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
	const deleted: string[] = [];
	const states: Array<[string, Record<string, unknown>]> = [];
	let queryResult: Array<Record<string, unknown>> = [];

	const ref = (id: string) => ({
		id,
		set: async (data: Record<string, unknown>) => void writes.push([id, data]),
		get: async () => ({ exists: id in statements, data: () => statements[id], ref: ref(id) }),
		collection: () => ({ doc: () => ({ id: 'verdict' }) }),
	});
	let previousState: Record<string, unknown> | undefined;
	const stateRef = {
		id: 'p',
		get: async () => ({ exists: previousState !== undefined, data: () => previousState }),
	};
	const query = (): Record<string, unknown> => ({
		where: query,
		get: async () => ({ docs: queryResult.map((row) => ({ data: () => row })) }),
	});
	const update = (target: { id: string }, data: Record<string, unknown>): void => {
		writes.push([target.id, data]);
	};
	const transaction = {
		get: (target: { get: () => unknown }) => target.get(),
		set: (target: { id: string }, data: Record<string, unknown>): void => {
			states.push([target.id, data]);
		},
		update,
		delete: (target: { id: string }) => void deleted.push(target.id),
	};
	const db = {
		collection: (name: string) => ({
			doc: (id: string) => (name === Collections.researchReplacements ? stateRef : ref(id)),
			where: query,
		}),
		batch: () => ({ set: update, update, commit: async () => undefined }),
		runTransaction: (run: (t: typeof transaction) => Promise<void>) => run(transaction),
	} as unknown as Firestore;

	const job = (kind: 'argument' | 'wording' | 'document', targetId: string) =>
		runResearchModeJob(db, { kind, targetId, requestedAt: 1, requestId: 'r' });

	beforeEach(() => {
		writes.length = 0;
		states.length = 0;
		deleted.length = 0;
		previousState = undefined;
		queryResult = [];
		mockGenerate.mockReset();
		mockFindSame.mockReset().mockResolvedValue([]);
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

	it('stores which arguments make the same point', async () => {
		mockFindSame.mockResolvedValue(['k0']);
		await job('argument', 'k1');
		expect(writes.find(([id]) => id === 'k1')?.[1]).toMatchObject({
			'researchValidity.sameAs': ['k0'],
		});
	});

	it('scores an argument also when that could not be found out', async () => {
		mockFindSame.mockRejectedValue(new Error('down'));
		await job('argument', 'k1');
		const stored = writes.find(([id]) => id === 'k1')?.[1];
		expect(stored).toHaveProperty(['researchValidity.force']);
		expect(stored).not.toHaveProperty(['researchValidity.sameAs']);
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

	it('looks at the replacement after every score, and not when the mode is off', async () => {
		await job('wording', 'p');
		expect(states).toEqual([
			['p', expect.objectContaining({ blocks: ['noProposal'], runningSince: null })],
		]);
		states.length = 0;
		statements.doc.signSettings = { researchMode: false };
		await job('wording', 'p');
		expect(states).toEqual([]);
	});

	it('starts a text that was changed outside the mode untested, and keeps the old one', async () => {
		const tested = { ...UNTESTED_RESEARCH_SCORE, evidenceMass: 3 };
		statements.p.researchScore = tested;
		statements.p.creator = {
			uid: 'a',
			displayName: 'A',
			email: '',
			photoURL: '',
			isAnonymous: false,
		};
		statements.p.creatorId = 'a';
		await job('wording', 'p');
		const first = states[0][1];
		statements.p.researchScore = tested;
		statements.p.statement = 'New text';
		previousState = { ...first, currentText: 'Text' };
		states.length = 0;
		await job('wording', 'p');
		const [fresh, updated] = states;
		expect(fresh[1]).toMatchObject({
			statement: 'New text',
			hide: true,
			researchScore: UNTESTED_RESEARCH_SCORE,
		});
		expect(updated[1]).toMatchObject({
			currentId: fresh[0],
			currentText: 'New text',
			accruedMs: 0,
		});
		expect(
			writes.find(([id, data]) => id === 'p' && 'researchCurrentWordingId' in data)?.[1],
		).toMatchObject({
			researchEarlierWordings: [{ wordingId: 'p', text: 'Text' }],
		});
	});

	it('does not touch an argument of a replaced wording', async () => {
		statements.p.researchEarlierWordings = [{ wordingId: 'p' }];
		await job('argument', 'k1');
		expect(mockGenerate).not.toHaveBeenCalled();
		expect(writes).toEqual([]);
	});

	it('removes a finished job, unless a newer one took its place', async () => {
		statements.j = { requestId: 'r' };
		await finishJob(db, 'j', 'older');
		expect(deleted).toEqual([]);
		await finishJob(db, 'j', 'r');
		expect(deleted).toEqual(['j']);
	});

	it('keeps the last score of a replaced wording', async () => {
		statements.p.researchEarlierWordings = [{ wordingId: 'p' }];
		statements.p.researchCurrentWordingId = 'o';
		await job('wording', 'p');
		expect(writes).toEqual([]);
	});

	it('asks again for an argument that got stuck, at the next change', async () => {
		mockGenerate.mockRejectedValue(new Error('down'));
		queryResult = [{ ...statements.k1, createdAt: 1 }];
		await job('wording', 'p');
		expect(writes.map(([id]) => id)).toContain('argument--k1');
	});
});

describe('an old critique on a new text', () => {
	it('stays a critique when the AI reads it as support', () => {
		const verdict = { relation: EvidenceRelation.corroborate };
		expect(countedRelation({ researchCarriedFrom: 'a' }, verdict)).toBe('falsify');
		expect(countedRelation({}, verdict)).toBe('corroborate');
	});
});
