import { StatementType } from '../../TypeEnums';
import type { Statement } from '../../statement/StatementTypes';
import { isPartBlocking, isPartNeeded } from '../partStanding';
import { joinPlainly, sameWords } from '../researchDraft';
import { BETA_PRIOR_VALIDITY, ResearchLink, UNTESTED_RESEARCH_SCORE } from '../researchModeModel';
import { findResearchPlace, isScoredArgument } from '../researchModeTree';

describe('sameWords', () => {
	it.each([
		['The model is right.', 'the  model is right'],
		['<p>97% &amp; more</p>', '97% & more'],
		['דיוק של 97%', ' דיוק של 97%. '],
	])('%p is %p', (a, b) => expect(sameWords(a, b)).toBe(true));
	it('other words are other words', () => expect(sameWords('97%', '98%')).toBe(false));
});

it('joins plainly when no draft came', () => {
	expect(joinPlainly('97% accuracy. ', ' by 100 repeats')).toBe('97% accuracy, by 100 repeats');
});

describe('isPartBlocking', () => {
	it('only a refuted part that most think is needed', () => {
		expect(isPartBlocking({ stands: 0.1, judged: 2, notNeeded: 0 })).toBe(true);
		expect(isPartBlocking({ stands: 0.4, judged: 2, notNeeded: 0 })).toBe(false);
		expect(isPartBlocking({ stands: 0.1, judged: 1, notNeeded: 2 })).toBe(false);
		expect(isPartNeeded({ judged: 1, notNeeded: 1 })).toBe(true);
	});
});

describe('findResearchPlace with parts', () => {
	type Fields = Record<string, unknown>;
	const evidence = { statementType: StatementType.evidence, researchValidity: BETA_PRIOR_VALIDITY };
	const option = { statementType: StatementType.option, parentId: 'p', statement: 'Other', researchScore: UNTESTED_RESEARCH_SCORE };
	const tree = (): Record<string, Fields> => ({
		doc: { statementType: 'document', parentId: 'g', signSettings: { researchMode: true } },
		p: { statementType: StatementType.paragraph, parentId: 'doc', statement: 'Text' },
		a: option,
		b: option,
		m: { ...evidence, parentId: 'a', researchLink: ResearchLink.premise, researchPartOf: ['a', 'b'] },
		k: { ...evidence, parentId: 'm' },
	});
	const find = (id: string, statements: Record<string, Fields>) =>
		findResearchPlace(async (key) => {
			const fields = statements[key];

			return fields && ({ statementId: key, ...fields } as unknown as Statement);
		}, id);

	it('knows the part an argument is below', async () => {
		const place = await find('k', tree());
		expect(place?.part?.statementId).toBe('m');
		expect(place?.wording.statementId).toBe('a');
	});

	it.each([{ hide: true }, {}])('moves to a wording that is still in the running (%p)', async (gone) => {
		const statements = tree();
		if ('hide' in gone) statements.a = { ...option, ...gone };
		else statements.p.researchEarlierWordings = [{ wordingId: 'a' }];
		const place = await find('m', statements);
		expect(place?.wording.statementId).toBe('b');
		expect(place?.isEarlier).toBe(false);
	});

	it('is gone when every wording is, and refuses a part of another part', async () => {
		const statements = tree();
		statements.a = { ...option, hide: true };
		statements.b = { ...option, hide: true };
		expect(await find('k', statements)).toBeNull();
		expect(await find('m', { ...tree(), m: { ...tree().m, researchPartOf: ['k'] } })).toBeNull();
	});
});

it('a question is no argument', () => {
	const question = { statementType: StatementType.evidence, researchValidity: BETA_PRIOR_VALIDITY, researchLink: ResearchLink.question };
	expect(isScoredArgument(question as unknown as Statement)).toBe(false);
});
