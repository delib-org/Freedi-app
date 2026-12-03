import { StatementType } from '../../TypeEnums';
import type { Statement } from '../../statement/StatementTypes';
import { BETA_PRIOR_VALIDITY, needsResearchRescore, UNTESTED_RESEARCH_SCORE } from '../researchModeModel';
import { findResearchPlace } from '../researchModeTree';

type Fields = Record<string, unknown>;

const tree = (): Record<string, Fields> => ({
	doc: { statementType: 'document', parentId: 'group', signSettings: { researchMode: true } },
	p: { statementType: StatementType.paragraph, parentId: 'doc', topParentId: 'group', statement: 'Text' },
	o: { statementType: StatementType.option, parentId: 'p', statement: 'Other', researchScore: UNTESTED_RESEARCH_SCORE },
	k1: { statementType: StatementType.evidence, parentId: 'o', researchValidity: BETA_PRIOR_VALIDITY },
	k2: { statementType: StatementType.evidence, parentId: 'k1', researchValidity: BETA_PRIOR_VALIDITY },
});

function find(id: string, statements = tree()) {
	return findResearchPlace(async (key) => {
		const fields = statements[key];

		return fields && ({ statementId: key, ...fields } as unknown as Statement);
	}, id);
}

describe('findResearchPlace', () => {
	it('finds the wording and document of a deep argument, by parent links only', async () => {
		const place = await find('k2');
		expect(place?.wording.statementId).toBe('o');
		expect(place?.paragraph.statementId).toBe('p');
		expect(place?.documentId).toBe('doc');
	});

	it('treats the paragraph as the current wording', async () => {
		expect((await find('p'))?.wording.statementId).toBe('p');
	});

	it.each<[string, string, Fields]>([
		['the mode is off', 'doc', { signSettings: { researchMode: false } }],
		['the document has no settings', 'doc', { signSettings: undefined }],
		['the wording was deleted', 'o', { hide: true }],
		['an argument above was deleted', 'k1', { hide: true }],
		['the argument was not written by the server', 'k2', { researchValidity: undefined }],
		['the server never admitted the proposal', 'o', { researchScore: undefined }],
		['the text is not text', 'p', { statement: 7 }],
		['a parent id is not text', 'o', { parentId: 7 }],
		['a parent id is reserved', 'o', { parentId: '__x__' }],
		['the paragraph is a heading', 'p', { blockType: 'h2' }],
		['the paragraph is an insertion point', 'p', { doc: { isInsertionPoint: true } }],
		['the paragraph is closed to interaction', 'p', { doc: { isNonInteractive: true } }],
		['the paragraph has no text', 'p', { statement: undefined }],
		['a parent is missing', 'o', { parentId: undefined }],
		['a parent id is not a document name', 'o', { parentId: 'a/b' }],
		['the arguments form a loop', 'k1', { parentId: 'k2' }],
	])('finds nothing when %s', async (_why, id, change) => {
		const statements = tree();
		statements[id] = { ...statements[id], ...change };
		expect(await find('k2', statements)).toBeNull();
	});

	it('does not treat a comment or an unknown id as part of it', async () => {
		const statements = { ...tree(), c: { statementType: StatementType.statement, parentId: 'p' } };
		expect(await find('c', statements)).toBeNull();
		expect(await find('nothing')).toBeNull();
	});
});

describe('needsResearchRescore', () => {
	const on = { researchMode: true };
	const heavier = {
		researchMode: true,
		researchModeAdvanced: { refutationWeight: 6, waitingPeriodDays: 7, closureThreshold: 0.9 },
	};

	it.each([
		[{}, on, true],
		[on, on, false],
		[on, heavier, true],
		[heavier, { ...heavier, researchMode: false }, false],
		[{}, {}, false],
	])('%p to %p: %p', (before, after, expected) => {
		expect(needsResearchRescore(before, after)).toBe(expected);
	});
});

describe('after a replacement', () => {
	const replaced = (): Record<string, Fields> => {
		const statements = tree();
		statements.p = { ...statements.p, researchCurrentWordingId: 'o', researchEarlierWordings: [{ wordingId: 'p' }] };

		return statements;
	};

	it('knows the current and the earlier wording', async () => {
		expect(await find('k2', replaced())).toMatchObject({ isCurrent: true, isEarlier: false });
		expect(await find('p', replaced())).toMatchObject({ isCurrent: false, isEarlier: true });
		expect(await find('p')).toMatchObject({ isCurrent: true, isEarlier: false });
		expect(await find('o')).toMatchObject({ isCurrent: false, isEarlier: false });
	});

	it('keeps the current wording when its proposal is hidden', async () => {
		const statements = replaced();
		statements.o = { ...statements.o, hide: true };
		expect(await find('o', statements)).toMatchObject({ isCurrent: true });
	});
});
