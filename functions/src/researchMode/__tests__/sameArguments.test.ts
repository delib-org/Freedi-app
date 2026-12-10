import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockEmbed = jest.fn<(texts: string[]) => Promise<Array<{ embedding: number[] }>>>();
const mockJudge =
	jest.fn<
		(
			pairs: Array<{ pairId: string; textA: string; textB: string }>,
		) => Promise<Array<{ pairId: string; verdict: string }>>
	>();
jest.mock('../../services/embedding-service', () => ({
	embeddingService: { generateBatchEmbeddings: mockEmbed },
}));
jest.mock('../../services/verdict-cache-service', () => ({
	judgeSemanticEquivalenceCached: mockJudge,
}));
jest.mock('../../config/gemini', () => ({ GEMINI_MODEL: 'm', getGenAI: jest.fn() }));

import {
	BETA_PRIOR_VALIDITY,
	DialogicType,
	StatementType,
	type ResearchValidity,
	type Statement,
} from '@freedi/shared-types';
import { findSame, groupArguments, siblingsOf } from '../sameArguments';
import { scoreTree } from '../scoreTree';

let created = 0;
function argument(
	id: string,
	parentId: string,
	validity: Partial<ResearchValidity> = {},
	fields: Partial<Statement> = {},
): Statement {
	created += 1;

	return {
		statementId: id,
		parentId,
		statementType: StatementType.evidence,
		creatorId: `author-${id}`,
		statement: id,
		dialecticType: DialogicType.critique,
		createdAt: created,
		researchValidity: { ...BETA_PRIOR_VALIDITY, ...validity },
		...fields,
	} as Statement;
}
const groupsOf = async (...tree: Statement[]): Promise<Record<string, string>> =>
	Object.fromEntries(await groupArguments('w', tree));

describe('findSame', () => {
	const a = argument('a', 'w');
	beforeEach(() => {
		mockEmbed.mockReset();
		mockJudge.mockReset();
	});
	const embed = (...similarities: number[]): void => {
		mockEmbed.mockResolvedValue(
			[1, ...similarities].map((s) => ({ embedding: [s, Math.sqrt(1 - s * s)] })),
		);
	};

	it('asks nothing when it is alone', async () => {
		expect(await findSame(a, [])).toEqual([]);
		expect(mockEmbed).not.toHaveBeenCalled();
	});

	it('joins only on the verdict "same", however similar', async () => {
		embed(0.99, 0.6, 0.6, 0.6);
		mockJudge.mockResolvedValue([
			{ pairId: 'b', verdict: 'related' },
			{ pairId: 'c', verdict: 'same' },
			{ pairId: 'd', verdict: 'opposite' },
			{ pairId: 'e', verdict: 'different' },
		]);
		expect(
			await findSame(
				a,
				['b', 'c', 'd', 'e'].map((id) => argument(id, 'w')),
			),
		).toEqual(['c']);
	});

	it('asks about the ten nearest above the floor', async () => {
		embed(0.4, ...Array.from({ length: 12 }, (_, i) => 0.5 + i / 100));
		mockJudge.mockResolvedValue([]);
		await findSame(
			a,
			Array.from({ length: 13 }, (_, i) => argument(`s${i}`, 'w')),
		);
		const asked = mockJudge.mock.calls[0][0].map(({ pairId }) => pairId);
		expect(asked).toHaveLength(10);
		expect(asked[0]).toBe('s12');
		expect(asked).not.toContain('s0');
	});

	it('lets a failure out, for the caller to count it alone', async () => {
		mockEmbed.mockRejectedValue(new Error('down'));
		await expect(findSame(a, [argument('b', 'w')])).rejects.toThrow();
	});
});

describe('groupArguments', () => {
	it('names a group after its oldest argument, whichever was judged', async () => {
		const tree = [argument('a', 'w'), argument('b', 'w', { sameAs: ['a'] }), argument('c', 'w')];
		expect(await groupsOf(...tree)).toEqual({ a: 'a', b: 'a' });
		expect(await groupsOf(...[...tree].reverse())).toEqual({ a: 'a', b: 'a' });
	});

	it('makes no chain', async () => {
		const groups = await groupsOf(
			argument('a', 'w'),
			argument('b', 'w', { sameAs: ['a'] }),
			argument('c', 'w', { sameAs: ['b'] }),
		);
		expect(Object.keys(groups)).toHaveLength(2);
	});

	it('keeps apart what an admin separated, in a larger group too', async () => {
		const tree = ['a', 'b', 'c', 'd', 'e'].map((id, index, all) =>
			argument(id, 'w', {
				sameAs: all.slice(0, index),
				...(id === 'e' && { separatedFrom: ['a'] }),
			}),
		);
		const groups = await groupsOf(...tree);
		expect(groups.a !== undefined && groups.a === groups.e).toBe(false);
	});

	it('never joins a critique and a strengthening, or arguments on other parents', async () => {
		expect(
			await groupsOf(
				argument('a', 'w'),
				argument('b', 'w', { sameAs: ['a'] }, { dialecticType: DialogicType.strengthen }),
				argument('c', 'a', { sameAs: ['a', 'd'] }),
				argument('d', 'b'),
			),
		).toEqual({});
	});

	it('joins the same answer under two copies', async () => {
		const tree = [
			argument('a', 'w'),
			argument('b', 'w', { sameAs: ['a'], groupId: 'a' }),
			argument('x', 'a'),
			argument('y', 'b', { sameAs: ['x'] }),
		];
		tree[0].researchValidity = { ...BETA_PRIOR_VALIDITY, groupId: 'a' };
		expect(await groupsOf(...tree)).toEqual({ a: 'a', b: 'a', x: 'x', y: 'x' });
		expect(siblingsOf(tree[3], tree).map(({ statementId }) => statementId)).toEqual(['x']);
	});

	it('ignores a judged argument that was deleted', async () => {
		expect(await groupsOf(argument('b', 'w', { sameAs: ['gone'] }))).toEqual({});
	});
});

describe('scoreTree with groups', () => {
	const votes = {
		evaluations: [],
		examinations: ['a', 'b'].map((statementId) => ({
			statementId,
			evaluatorId: 'r',
			evaluation: -1,
		})),
	};
	const numbers = { force: 0.8, severity: 0.4 };

	it('counts one person once, and keeps what was judged', async () => {
		const tree = [argument('a', 'w', numbers), argument('b', 'w', { ...numbers, sameAs: ['a'] })];
		const { score, validities } = scoreTree('w', tree, votes, 4, await groupArguments('w', tree));
		expect(score.mean).toBeCloseTo(scoreTree('w', [tree[0]], votes, 4).score.mean, 12);
		expect(validities.get('b')).toMatchObject({ groupId: 'a', sameAs: ['a'] });
		expect(validities.get('a')?.stands).toBe(validities.get('b')?.stands);
	});

	it('takes the group off an argument that left it', () => {
		const tree = [argument('a', 'w', { ...numbers, groupId: 'a', separatedFrom: ['b'] })];
		const validity = scoreTree('w', tree, votes, 4).validities.get('a');
		expect(validity).not.toHaveProperty('groupId');
		expect(validity?.separatedFrom).toEqual(['b']);
	});
});
