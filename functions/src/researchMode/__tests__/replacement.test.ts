import { describe, expect, it, jest } from '@jest/globals';

jest.mock('../../config/gemini', () => ({ GEMINI_MODEL: 'model', getGenAI: () => ({}) }));

import {
	BETA_PRIOR_VALIDITY,
	DialogicType,
	EvidenceStatus,
	StatementType,
	UNTESTED_RESEARCH_SCORE,
	type Statement,
} from '@freedi/shared-types';
import { findReplacement, type ReplacementInput } from '../replacement';

const score = (combined: number, alpha = 2, beta = 2, pendingCount = 0) => ({
	...UNTESTED_RESEARCH_SCORE,
	combined,
	alpha,
	beta,
	pendingCount,
});
const wording = (
	statementId: string,
	researchScore = score(0),
	fields: Partial<Statement> = {},
): Statement =>
	({
		statementId,
		parentId: 'p',
		statementType: StatementType.option,
		createdAt: 1,
		researchScore,
		...fields,
	}) as Statement;
const critique = (parentId: string, stands: number, fields: Partial<Statement> = {}): Statement =>
	({
		statementId: `k-${parentId}`,
		parentId,
		statementType: StatementType.evidence,
		dialecticType: DialogicType.critique,
		evidenceStatus: EvidenceStatus.scored,
		researchValidity: { ...BETA_PRIOR_VALIDITY, stands },
		...fields,
	}) as Statement;

const strong = score(0.6, 8, 2);
const weak = score(-0.2, 2, 6);
const paragraph = { ...wording('p', weak), statementType: StatementType.paragraph } as Statement;
const find = (change: Partial<ReplacementInput> = {}) =>
	findReplacement({
		paragraph,
		documentId: 'd',
		options: [wording('o', strong)],
		evidence: [critique('o', 0.1)],
		now: 9,
		...change,
	});

describe('findReplacement', () => {
	it('finds a tested, wanted, clearly better wording', () => {
		const found = find();
		expect(found).toMatchObject({
			candidateId: 'o',
			blocks: [],
			currentId: 'p',
			newestProposalAt: 1,
			updatedAt: 9,
		});
		expect(found.probability).toBeGreaterThan(0.9);
	});

	it.each<[string, Partial<ReplacementInput>]>([
		['noProposal', { options: [] }],
		['noProposal', { options: [wording('o', strong, { hide: true })] }],
		['noProposal', { options: [wording('o', strong, { researchScore: undefined })] }],
		['noLeader', { options: [wording('o', score(0))] }],
		['noLeader', { options: [wording('o', score(-0.1, 9, 2))] }],
		['currentLeads', { paragraph: { ...paragraph, researchScore: score(0.7, 8, 2) } as Statement }],
		['currentLeads', { paragraph: { ...paragraph, researchScore: score(0.6, 8, 2) } as Statement }],
	])('%s: no candidate (%#)', (block, change) => {
		expect(find(change)).toMatchObject({ candidateId: null, blocks: [block] });
	});

	it.each<[string, Partial<ReplacementInput>]>([
		['notTested', { evidence: [] }],
		// Support alone is not a test
		['notTested', { evidence: [critique('o', 0.1, { dialecticType: DialogicType.strengthen })] }],
		// Not examined, or it stands
		['notTested', { evidence: [critique('o', 0.5)] }],
		['notTested', { evidence: [critique('o', 0.8)] }],
		// Of another wording, or deleted
		['notTested', { evidence: [critique('p', 0.1)] }],
		['notTested', { evidence: [critique('o', 0.1, { hide: true })] }],
		[
			'notClear',
			{
				options: [wording('o', score(0.3, 3, 2))],
				paragraph: { ...paragraph, researchScore: score(0, 2, 2) } as Statement,
			},
		],
		['waitingProposed', { options: [wording('o', score(0.6, 8, 2, 1))] }],
		[
			'waitingCurrent',
			{ paragraph: { ...paragraph, researchScore: score(-0.2, 2, 6, 1) } as Statement },
		],
		[
			'scoring',
			{
				evidence: [
					critique('o', 0.1),
					critique('p', 0.5, { evidenceStatus: EvidenceStatus.pending }),
				],
			},
		],
		['frozen', { isFrozen: true }],
	])('%s blocks the candidate (%#)', (block, change) => {
		const found = find(change);
		expect(found.candidateId).toBe('o');
		expect(found.blocks).toContain(block);
	});

	it('compares with the wording that is current now, and forgets earlier ones', () => {
		const replaced = {
			...paragraph,
			researchCurrentWordingId: 'o',
			researchEarlierWordings: [{ wordingId: 'p' }, { wordingId: 'o0' }],
		} as Statement;
		const options = [
			wording('o', score(0.1, 2, 4)),
			wording('o0', score(0.9, 9, 2)),
			wording('n', strong),
		];
		expect(find({ paragraph: replaced, options, evidence: [critique('n', 0.1)] })).toMatchObject({
			currentId: 'o',
			candidateId: 'n',
			blocks: [],
		});
	});
});
