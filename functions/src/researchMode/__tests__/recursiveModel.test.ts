import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGenerate = jest.fn<() => Promise<{ response: { text: () => string } }>>();
jest.mock('../../config/gemini', () => ({
	GEMINI_MODEL: 'model',
	getGenAI: () => ({ getGenerativeModel: () => ({ generateContent: mockGenerate }) }),
}));

import {
	BETA_PRIOR_VALIDITY,
	carryCritiques,
	critiquesToCarry,
	DialogicType,
	ResearchLink,
	StatementType,
	type Statement,
} from '@freedi/shared-types';
import { improvedFrom } from '../carryToImproved';
import { draftTexts } from '../draftTexts';
import { argumentsBelow, partsWithBelow, scoreTree, type StoredVote } from '../scoreTree';

const WEIGHT = 4;

function evidence(id: string, parentId: string, fields: Partial<Statement> = {}): Statement {
	return {
		statementId: id,
		parentId,
		parents: ['doc', 'p', parentId],
		statementType: StatementType.evidence,
		creatorId: 'author',
		statement: id,
		createdAt: 1,
		researchValidity: { ...BETA_PRIOR_VALIDITY, force: 0.8, severity: 0.4 },
		dialecticType: DialogicType.critique,
		...fields,
	} as Statement;
}

function part(id: string, link: ResearchLink, wordings: string[]): Statement {
	return evidence(id, wordings[0], {
		researchLink: link,
		researchPartOf: wordings,
		dialecticType: undefined,
		researchValidity: BETA_PRIOR_VALIDITY,
	});
}

function vote(statementId: string, voter: string, evaluation: number): StoredVote {
	return { statementId, evaluatorId: voter, evaluation };
}

function notNeeded(statementId: string, voter: string, wordingId: string): StoredVote {
	return { ...vote(statementId, voter, 1), facet: 'notNeeded', wordingId };
}

function score(wordingId: string, all: Statement[], examinations: StoredVote[] = []) {
	return scoreTree(
		wordingId,
		argumentsBelow(wordingId, all),
		{ evaluations: [], examinations },
		WEIGHT,
		new Map(),
		partsWithBelow(wordingId, all),
	);
}

const critique = evidence('k', 'A');
const voted = [vote('k', 'r1', 1), vote('k', 'r2', 1)];

describe('questions', () => {
	it('move nothing and wait for nobody', () => {
		const question = evidence('q', 'A', { researchLink: ResearchLink.question });
		expect(score('A', [critique, question], voted).score).toEqual(
			score('A', [critique], voted).score,
		);
	});
});

describe('carried critiques', () => {
	const carry = (originals: Statement[]): Statement[] =>
		carryCritiques(
			critiquesToCarry('A', originals),
			{ statementId: 'B', parents: ['doc', 'p'] },
			9,
		);

	it('come along when they stand or wait, not when they fell or support', () => {
		const fell = { ...BETA_PRIOR_VALIDITY, beta: 5, stands: 0.1 };
		const stood = { ...BETA_PRIOR_VALIDITY, alpha: 5, stands: 0.9 };
		const found = critiquesToCarry('A', [
			critique,
			evidence('fell', 'A', { researchValidity: fell }),
			evidence('stood', 'A', { researchValidity: stood }),
			evidence('support', 'A', { dialecticType: DialogicType.strengthen }),
			evidence('question', 'A', { researchLink: ResearchLink.question }),
			evidence('hidden', 'A', { hide: true }),
			evidence('reply', 'k'),
		]);
		expect(found.map(({ statementId }) => statementId)).toEqual(['k', 'stood']);
	});

	it('get the same id again, also from a copy, and no old votes', () => {
		const [copy] = carry([critique]);
		expect(copy).toMatchObject({
			statementId: 'k--B',
			parentId: 'B',
			parents: ['doc', 'p', 'B'],
			researchCarriedFrom: 'k',
			researchValidity: { alpha: BETA_PRIOR_VALIDITY.alpha, stands: 0.5, force: 0.8 },
		});
		const [again] = carryCritiques([copy], { statementId: 'C', parents: ['doc', 'p'] }, 10);
		expect(again).toMatchObject({ statementId: 'k--C', researchCarriedFrom: 'k' });
	});

	it('unanswered, move nothing but wait', () => {
		const { score: unanswered } = score('B', carry([critique]));
		expect(unanswered.mean).toBe(score('B', []).score.mean);
		expect(unanswered.pendingCount).toBe(1);
	});

	it("survived, they prove less than a test of one's own", () => {
		const no = (id: string): StoredVote[] => [vote(id, 'r1', -1), vote(id, 'r2', -1)];
		const carried = score('B', carry([critique]), no('k--B')).score.mean;
		const own = score('A', [critique], no('k')).score.mean;
		expect(carried).toBeGreaterThan(0.5);
		expect(carried).toBeLessThan(own);
	});

	it('still standing, they count in full', () => {
		const yes = (id: string): StoredVote[] => [vote(id, 'r1', 1), vote(id, 'r2', 1)];
		expect(score('B', carry([critique]), yes('k--B')).score.mean).toBe(
			score('A', [critique], yes('k')).score.mean,
		);
	});
});

describe('premises', () => {
	const premise = part('m', ResearchLink.premise, ['A', 'B']);
	const refuted = [vote('m', 'r1', -1), vote('m', 'r2', -1)];

	it('move no number of the wording, whatever was said of them', () => {
		const { score: without } = score('A', [critique], voted);
		for (const votes of [[], refuted, [vote('m', 'r1', 1)]]) {
			const { score: with_ } = score('A', [critique, premise], [...voted, ...votes]);
			expect({ ...with_, pendingCount: 0, blockedBy: undefined }).toEqual({
				...without,
				pendingCount: 0,
				blockedBy: undefined,
			});
		}
	});

	it('block when refuted, in every wording that has them; one rejection is not enough', () => {
		expect(score('A', [premise], refuted.slice(0, 1)).score.blockedBy).toBeUndefined();
		expect(score('A', [premise], refuted).score.blockedBy).toEqual(['m']);
		expect(score('B', [premise], refuted).score.blockedBy).toEqual(['m']);
		expect(score('C', [premise], refuted).score.blockedBy).toBeUndefined();
	});

	it('wait until somebody answers, and the author does not count', () => {
		expect(score('A', [premise], [vote('m', 'author', -1)]).score.pendingCount).toBe(1);
		expect(score('A', [premise], [vote('m', 'r1', 1)]).score.pendingCount).toBe(0);
		expect(score('A', [premise], [notNeeded('m', 'r1', 'A')]).score.pendingCount).toBe(0);
		expect(score('B', [premise], [notNeeded('m', 'r1', 'A')]).score.pendingCount).toBe(1);
	});

	it('not needed by most, they do nothing in that wording only', () => {
		const votes = [...refuted, notNeeded('m', 'r1', 'B'), notNeeded('m', 'r2', 'B')];
		expect(score('B', [premise], votes).score.blockedBy).toBeUndefined();
		expect(score('A', [premise], votes).score.blockedBy).toEqual(['m']);
	});

	it('hidden, or only suggested elsewhere, they do nothing', () => {
		expect(score('A', [{ ...premise, hide: true }], refuted).score.blockedBy).toBeUndefined();
	});

	it('are tested by arguments too', () => {
		const below = evidence('k2', 'm', {
			researchValidity: { ...BETA_PRIOR_VALIDITY, force: 0.9, severity: 0.9 },
		});
		const { validities } = score('A', [premise, below], [vote('k2', 'r1', 1), vote('k2', 'r2', 1)]);
		expect(validities.get('m')?.stands).toBeLessThan(0.5);
	});
});

describe('consequences', () => {
	it('move nothing, block nothing and hold nothing up', () => {
		const consequence = part('c', ResearchLink.consequence, ['A']);
		const votes = [vote('c', 'r1', -1), vote('c', 'r2', -1)];
		expect(score('A', [critique, consequence], [...voted, ...votes]).score).toEqual(
			score('A', [critique], voted).score,
		);
		expect(score('A', [consequence]).score.pendingCount).toBe(0);
	});

	it('how good one would be does not say whether it happens', () => {
		const consequence = part('c', ResearchLink.consequence, ['A']);
		const wanted: StoredVote = { ...vote('c', 'r1', -1), facet: 'wanted' };
		expect(score('A', [consequence], [wanted]).validities.get('c')?.stands).toBe(0.5);
	});
});

describe('draftTexts', () => {
	beforeEach(() => {
		mockGenerate.mockReset();
	});

	it('returns one joined sentence', async () => {
		mockGenerate.mockResolvedValue({
			response: { text: () => '{"texts":["97%, by 100 repeats","x"]}' },
		});
		const request = {
			kind: 'join',
			sentence: '97%',
			question: 'How?',
			answer: '100 repeats',
		} as const;
		await expect(draftTexts(request)).resolves.toEqual(['97%, by 100 repeats']);
	});

	it('returns one question for a whole document', async () => {
		mockGenerate.mockResolvedValue({
			response: { text: () => '{"texts":["How do we find blight early?","Other?"]}' },
		});
		const request = {
			kind: 'question',
			sentence: 'Tomato plan',
			document: 'Scan leaves daily.',
		} as const;
		await expect(draftTexts(request)).resolves.toEqual(['How do we find blight early?']);
		expect(mockGenerate).toHaveBeenCalledWith(expect.stringContaining('Scan leaves daily.'));
	});

	it('refuses an unusable answer', async () => {
		mockGenerate.mockResolvedValue({ response: { text: () => '{"text":"x"}' } });
		await expect(draftTexts({ kind: 'premises', sentence: 's', known: [] })).rejects.toThrow();
	});
});

describe('the critic says that the new text answers it', () => {
	const copy = carryCritiques([critique], { statementId: 'B', parents: ['doc', 'p'] }, 9)[0];
	const answered = { ...copy, researchIsAnswered: true } as Statement;

	it('counts as one person who says that it does not apply, at half credit', () => {
		const { score: after } = score('B', [answered]);
		expect(after.mean).toBeGreaterThan(0.5);
		expect(after.pendingCount).toBe(0);
		expect(after.mean).toBe(score('B', [copy], [vote('k--B', 'r1', -1)]).score.mean);
	});

	it('does not overrule those who say that it still applies', () => {
		const still = ['r1', 'r2', 'r3'].map((voter) => vote('k--B', voter, 1));
		expect(score('B', [answered], still).score.mean).toBeLessThan(0.5);
	});
});

describe('wordings that improve one', () => {
	const option = (statementId: string, researchImprovesOn?: string): Statement =>
		({ statementId, researchImprovesOn }) as Statement;

	it('and those that improve them, once each, also in a circle', () => {
		const options = [option('B', 'A'), option('C', 'B'), option('D'), option('A', 'C')];
		expect(improvedFrom('A', options).map(({ statementId }) => statementId)).toEqual(['B', 'C']);
	});
});
