import { Collections, type Statement, type User } from '@freedi/shared-types';
import { fakeDbFrom } from '../../__tests__/testUtils';

jest.mock('../../../db', () => {
	const { createFakeDb } = jest.requireActual('../../__tests__/fakeFirestore');

	return { db: createFakeDb() };
});
jest.mock('../../../config/openai-chat', () => ({
	TAXONOMY_MODEL: 'test-model',
	callLLM: jest.fn(),
	extractJson: (s: string) => s,
}));

import * as dbModule from '../../../db';
import {
	applyCutoff,
	buildDraftPrompt,
	fixtureDraft,
	loadDraftSources,
	parseDraft,
	writeDraftParagraphs,
	type DraftSource,
	type DraftSuggestion,
} from '../draftWriter';

const db = fakeDbFrom(dbModule);
const DOC = 'doc-1';
const SRC = 'survey-1';
const creator: User = {
	uid: 'alice',
	displayName: 'Alice',
	email: 'a@x.com',
	photoURL: '',
	isAnonymous: false,
};

function sugg(
	id: string,
	consensus: number,
	raters: number,
	extra: Record<string, unknown> = {},
): void {
	db.seed(Collections.statements, id, {
		statementId: id,
		statement: `Suggestion ${id}`,
		statementType: 'option',
		parentId: SRC,
		topParentId: 'top-1',
		consensus,
		evaluation: { numberOfEvaluators: raters },
		...extra,
	});
}

function s(id: string, consensus: number, n: number): DraftSuggestion {
	return {
		statementId: id,
		sourceId: SRC,
		text: id,
		consensus,
		averageEvaluation: 0.8,
		numberOfEvaluators: n,
	};
}

describe('applyCutoff', () => {
	const all = [s('a', 0.9, 10), s('b', 0.7, 2), s('c', 0.5, 6), s('d', 0.1, 8)];

	it('topN keeps the best N with enough raters', () => {
		expect(
			applyCutoff(all, { mode: 'topN', n: 2, minEvaluators: 3 }, new Set()).map(
				(x) => x.statementId,
			),
		).toEqual(['a', 'c']);
	});

	it('threshold keeps consensus at or above the minimum', () => {
		expect(
			applyCutoff(all, { mode: 'threshold', minConsensus: 0.5 }, new Set()).map(
				(x) => x.statementId,
			),
		).toEqual(['a', 'b', 'c']);
	});

	it('chosen keeps the top answers, falling back to topN when none are chosen', () => {
		expect(
			applyCutoff(all, { mode: 'chosen' }, new Set(['c', 'd'])).map((x) => x.statementId),
		).toEqual(['c', 'd']);
		expect(applyCutoff(all, { mode: 'chosen' }, new Set()).length).toBe(4);
	});
});

describe('loadDraftSources', () => {
	beforeEach(() => {
		db.reset();
		db.seed(Collections.statements, SRC, {
			statementId: SRC,
			statement: 'Which ideas?',
			parentId: 'top-1',
			topParentId: 'top-1',
		});
		sugg('s1', 0.8, 5);
		sugg('s2', 0.6, 5, { hide: true });
		sugg('s3', 0.9, 5, { integratedInto: 'cluster-1' });
		sugg('cluster-1', 0.9, 9, { isCluster: true, integratedOptions: ['s3'] });
	});

	it('excludes hidden and absorbed suggestions, keeps clusters', async () => {
		const sources = await loadDraftSources([SRC], { mode: 'topN', n: 10 });
		expect(sources).toHaveLength(1);
		expect(sources[0].suggestions.map((x) => x.statementId)).toEqual(['cluster-1', 's1']);
	});

	it('carries the average rating and has no declared size when nobody declared one', async () => {
		sugg('s4', 0.33, 5, { evaluation: { numberOfEvaluators: 5, averageEvaluation: 1 } });
		const [source] = await loadDraftSources([SRC], { mode: 'topN', n: 10 });
		expect(source.suggestions.find((x) => x.statementId === 's4')?.averageEvaluation).toBe(1);
		expect(source.declaredPopulation).toBeUndefined();
	});

	it('takes the declared size from the question, else from the top group it was handed', async () => {
		const top = {
			statementId: 'top-1',
			statement: 'Group',
			parentId: 'top',
			evaluationSettings: { targetPopulation: 40 },
		} as unknown as Statement;
		const [fromTop] = await loadDraftSources([SRC], { mode: 'topN', n: 10 }, top);
		expect(fromTop.declaredPopulation).toBe(40);

		db.seed(Collections.statements, SRC, {
			statementId: SRC,
			statement: 'Which ideas?',
			parentId: 'top-1',
			topParentId: 'top-1',
			evaluationSettings: { targetPopulation: 5 },
		});
		const [fromQuestion] = await loadDraftSources([SRC], { mode: 'topN', n: 10 }, top);
		expect(fromQuestion.declaredPopulation).toBe(5);
	});

	it("ignores a top group that is not the source's own", async () => {
		const stranger = {
			statementId: 'other-top',
			statement: 'Other',
			parentId: 'top',
			evaluationSettings: { targetPopulation: 900 },
		} as unknown as Statement;
		const [source] = await loadDraftSources([SRC], { mode: 'topN', n: 10 }, stranger);
		expect(source.declaredPopulation).toBeUndefined();
	});
});

describe('buildDraftPrompt', () => {
	// Five people, every one at the maximum: the discounted score is about 0.33.
	function unanimous(id: string, raters: number): DraftSuggestion {
		return {
			statementId: id,
			sourceId: SRC,
			text: `Do ${id}`,
			consensus: 0.33,
			averageEvaluation: 1,
			numberOfEvaluators: raters,
		};
	}

	function prompt(
		raters: number,
		declaredPopulation?: number,
	): { system: string; user: string; all: string } {
		const source: DraftSource = {
			statement: {
				statementId: SRC,
				statement: 'What do we agree on?',
				evaluation: { asParentTotalEvaluators: raters },
			} as unknown as Statement,
			suggestions: [unanimous('s1', raters), unanimous('s2', raters)],
			...(declaredPopulation !== undefined ? { declaredPopulation } : {}),
		};
		const built = buildDraftPrompt({ sources: [source], topQuestion: 'Main?', languageCode: 'en' });

		return { ...built, all: `${built.system}\n${built.user}` };
	}

	it('never hands the model a bare consensus figure, and forbids quoting the score', () => {
		const { system, user, all } = prompt(5, 5);
		expect(all).not.toMatch(/consensus=/);
		expect(all).not.toContain('consensus 0..1');
		expect(user).toContain('internal ranking score 0.33, not for readers');
		expect(system).toContain('NEVER show the internal ranking score');
		expect(system).toContain('Never call it "medium", "moderate" or "partial"');
	});

	it('gives each suggestion its raters and average rating in words', () => {
		const { user } = prompt(5, 5);
		expect(user).toContain(
			'[id=s1 | rated by 5 people, average rating +100 on a -100 to +100 scale (very high);',
		);
	});

	it('keeps the draft a text of agreements, with at most one short clause on the group', () => {
		const { system } = prompt(5, 5);
		expect(system).toContain('NOT a report on the ratings');
		expect(system).toContain('ONE short clause about the group');
		expect(system).toContain('If the draft has no such place, say nothing about numbers');
		expect(system).not.toContain('consensus is thin');
		expect(system).toContain('Few raters alone do not make a highly rated suggestion');
	});

	describe('when N is declared and everyone rated', () => {
		const { system, user } = prompt(5, 5);

		it('states the declared size and that all of it rated', () => {
			expect(user).toContain('People who rated at least one answer: 5.');
			expect(user).toContain('Declared group size: 5 people. 5 of 5 rated; 0 have not rated yet.');
		});

		it("lets the text speak as the group's own agreement, and still calls the group small", () => {
			expect(system).toContain(
				"most of the declared group rated (5 of 5), so the text may speak as the group's own agreement",
			);
			expect(user).toContain('This is a SMALL group');
			expect(system).toContain('"broad consensus", "wide agreement", "the public"');
			expect(system).toContain('it calls it small');
		});
	});

	describe('when no N is declared', () => {
		const { system, user } = prompt(5);

		it('says the size is not defined and forbids generalising', () => {
			expect(user).toContain('Declared group size: NOT DEFINED');
			expect(system).toContain('the size of the group is not defined (5 people rated)');
			expect(system).toContain('Do not generalise to a wider public, community or population');
		});
	});

	describe('when the raters are a sample of a larger N', () => {
		const { system, user } = prompt(30, 1000);

		it('presents the suggestions as an indication from a sample only', () => {
			expect(user).toContain('30 of 1000 rated; 970 have not rated yet.');
			expect(system).toContain('the 30 raters are a small sample of a population of 1000');
			expect(system).toContain('NOT as the position of that population');
		});

		it('does not call thirty raters a small group', () => {
			expect(user).not.toContain('SMALL group');
			expect(system).not.toContain('it calls it small');
		});
	});

	it('gives each source question its own reach when a draft has several', () => {
		const one: DraftSource = {
			statement: { statementId: 'q1', statement: 'First?' } as Statement,
			suggestions: [unanimous('a', 12)],
			declaredPopulation: 40,
		};
		const two: DraftSource = {
			statement: { statementId: 'q2', statement: 'Second?' } as Statement,
			suggestions: [unanimous('b', 4)],
		};
		const { system } = buildDraftPrompt({
			sources: [one, two],
			topQuestion: 'Main?',
			languageCode: 'en',
		});
		expect(system).toContain('For "First?": only 12 of 40 rated.');
		expect(system).toContain(
			'For "Second?": the size of the group is not defined (4 people rated)',
		);
	});
});

describe('parseDraft', () => {
	const sources: DraftSource[] = [
		{
			statement: { statementId: SRC, statement: 'Q' } as Statement,
			suggestions: [s('s1', 0.8, 5)],
		},
	];

	it('keeps only known source ids and drops empty paragraphs', () => {
		const draft = parseDraft(
			{
				title: 'Plan',
				sections: [
					{
						heading: 'A',
						paragraphs: [{ text: 'Do X', sourceIds: ['s1', 'ghost'] }, { text: '  ' }],
					},
					{ heading: 'Empty', paragraphs: [{ text: '' }] },
				],
				openGaps: [{ text: 'Who pays?', sourceIds: ['s1'] }],
			},
			sources,
		);
		expect(draft.sections).toHaveLength(1);
		expect(draft.sections[0].paragraphs[0].sourceIds).toEqual(['s1']);
		expect(draft.openGaps).toHaveLength(1);
	});

	it('rejects a draft without sections', () => {
		expect(() => parseDraft({ title: 'x', sections: [] }, sources)).toThrow();
	});
});

describe('writeDraftParagraphs', () => {
	const sources: DraftSource[] = [
		{
			statement: { statementId: SRC, statement: 'Which ideas?' } as Statement,
			suggestions: [s('s1', 0.8, 5), s('s2', 0.6, 4)],
		},
	];

	beforeEach(() => {
		db.reset();
		db.seed(Collections.statements, DOC, {
			statementId: DOC,
			statement: 'Doc',
			statementType: 'document',
			parentId: 'top-1',
			topParentId: 'top-1',
			isDocument: true,
		});
	});

	function paragraphs(): Statement[] {
		return [...(db.store.get(Collections.statements)?.values() ?? [])]
			.filter((d) => d.parentId === DOC && d.hide !== true)
			.sort((a, b) => (a.order as number) - (b.order as number)) as unknown as Statement[];
	}

	it('writes headings, paragraphs with provenance and an open-questions section', async () => {
		const draft = fixtureDraft(sources, 'Main?');
		draft.openGaps = [{ text: 'Who pays?', sourceIds: ['s1'] }];
		const result = await writeDraftParagraphs({
			document: db.read(Collections.statements, DOC) as unknown as Statement,
			draft,
			sources,
			creator,
			runId: 'run-1',
			languageCode: 'en',
			now: 1000,
		});
		expect(result).toEqual({ paragraphCount: 2, openGaps: 1 });
		const rows = paragraphs();
		expect(rows.map((p) => p.blockType)).toEqual(['h2', 'paragraph', 'paragraph', 'h2', 'li']);
		expect(rows[1].statementType).toBe('paragraph');
		expect(rows[1].doc?.isOfficialParagraph).toBe(true);
		expect(rows[1].derivedFromStatementId).toBe('s1');
		expect(
			(rows[1] as unknown as { draftProvenance: { sources: unknown[] } }).draftProvenance.sources,
		).toEqual([{ statementId: 's1', consensus: 0.8, numberOfEvaluators: 5 }]);
		expect(rows[3].statement).toBe('Open questions');
		expect(db.read(Collections.statements, DOC)?.lastDraftRunId).toBe('run-1');
	});

	it('hides earlier AI paragraphs and keeps human ones after the new text', async () => {
		db.seed(Collections.statements, 'old-ai', {
			statementId: 'old-ai',
			statement: 'old',
			statementType: 'paragraph',
			parentId: DOC,
			order: 0,
			draftProvenance: { draftRunId: 'run-0', sources: [] },
		});
		db.seed(Collections.statements, 'human', {
			statementId: 'human',
			statement: 'Preamble by Sigal',
			statementType: 'paragraph',
			parentId: DOC,
			order: 1,
		});
		await writeDraftParagraphs({
			document: db.read(Collections.statements, DOC) as unknown as Statement,
			draft: fixtureDraft(sources, 'Main?'),
			sources,
			creator,
			runId: 'run-2',
			languageCode: 'he',
			now: 2000,
		});
		expect(db.read(Collections.statements, 'old-ai')?.hide).toBe(true);
		const rows = paragraphs();
		expect(rows[rows.length - 1].statementId).toBe('human');
		expect(rows[rows.length - 1].order).toBe(3);
	});
});
