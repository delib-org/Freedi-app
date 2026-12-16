import { ResultsBy, Statement, StatementType } from '@freedi/shared-types';
import {
	TOP_ANSWERS_DEFAULT,
	TOP_ANSWERS_MAX,
	activeFilterChoice,
	mapFilterChoicePatch,
	passesMapFilter,
	resolveMapFilter,
	selectTopAnswerIds,
	toLocalFilterFields,
	type MapFilterChoice,
	type MapFilterFields,
} from '../mapFilter';
import { canSeeScore, type CanSeeScoreInput } from '../../../questionScreen/canSeeScore';
import { loadLocalFilter, saveLocalFilter } from '../mapLocalFilter';

function answer(id: string, overrides: Partial<Statement> = {}): Statement {
	return {
		statementId: id,
		statement: id,
		statementType: StatementType.option,
		parentId: 'q',
		createdAt: 1000,
		consensus: 0,
		...overrides,
	} as Statement;
}

describe('resolveMapFilter', () => {
	it('is off when nothing is stored', () => {
		expect(resolveMapFilter(null, undefined)).toEqual({
			choice: 'none',
			minConsensus: -1,
			minAverageEvaluation: -1,
			topAnswersLimit: TOP_ANSWERS_DEFAULT,
		});
	});

	it('reads a positive limit with no score filter as top answers', () => {
		const filter = resolveMapFilter(null, { filterMetric: 'none', topAnswersLimit: 6 });

		expect(filter.choice).toBe('top');
		expect(filter.topAnswersLimit).toBe(6);
	});

	it('lets a score filter picked in an older build win over the limit it left behind', () => {
		expect(resolveMapFilter(null, { filterMetric: 'consensus', topAnswersLimit: 6 }).choice).toBe(
			'consensus',
		);
		expect(resolveMapFilter(null, { filterMetric: 'average', topAnswersLimit: 6 }).choice).toBe(
			'average',
		);
	});

	it('reads a limit of 0 as off, so a cleared limit falls back to the score filter', () => {
		expect(resolveMapFilter(null, { filterMetric: 'consensus', topAnswersLimit: 0 }).choice).toBe(
			'consensus',
		);
	});

	it('keeps a stored limit inside 1 to 20', () => {
		expect(resolveMapFilter(null, { topAnswersLimit: 99 }).topAnswersLimit).toBe(TOP_ANSWERS_MAX);
		expect(resolveMapFilter(null, { topAnswersLimit: 0.4 }).topAnswersLimit).toBe(1);
	});

	it('lets a local override replace the shared filter whole', () => {
		const filter = resolveMapFilter(
			{ filterMetric: 'none', minConsensus: -1, minAverageEvaluation: -1 },
			{ filterMetric: 'none', topAnswersLimit: 6 },
		);

		expect(filter.choice).toBe('none');
	});
});

describe('activeFilterChoice: no filter shows the ranking before the viewer has rated', () => {
	const unrated: CanSeeScoreInput = {
		isHost: false,
		isOwnAnswer: false,
		hasRated: false,
		ratingClosed: false,
		isDeadlinePassed: false,
		stage: 1,
		showLiveResults: true,
	};
	const filters: ReadonlyArray<[MapFilterChoice, MapFilterFields]> = [
		['top', { filterMetric: 'none', topAnswersLimit: 6 }],
		['consensus', { filterMetric: 'consensus', minConsensus: 0.5 }],
		['average', { filterMetric: 'average', minAverageEvaluation: 0.5 }],
	];

	it.each(filters)('%s rests until the viewer rates; a host sees it at once', (choice, stored) => {
		const filter = resolveMapFilter(null, stored);
		const choiceFor = (viewer: Partial<CanSeeScoreInput>) =>
			activeFilterChoice(filter, canSeeScore({ ...unrated, ...viewer }));

		expect(choiceFor({})).toBe('none');
		expect(choiceFor({ hasRated: true })).toBe(choice);
		expect(choiceFor({ isHost: true })).toBe(choice);
		expect(choiceFor({ isHost: true, hasRated: true, showLiveResults: false })).toBe('none');
	});
});

describe('mapFilterChoicePatch', () => {
	const current = resolveMapFilter(null, { filterMetric: 'consensus', minConsensus: 0.2 });

	it('stores top answers as filterMetric none, so older builds show everything', () => {
		expect(mapFilterChoicePatch('top', current)).toEqual({
			filterMetric: 'none',
			topAnswersLimit: TOP_ANSWERS_DEFAULT,
		});
	});

	it('turns the limit off with 0 when another choice is picked, which a merge write keeps', () => {
		const top = resolveMapFilter(null, { filterMetric: 'none', topAnswersLimit: 8 });

		expect(mapFilterChoicePatch('average', top)).toEqual({
			filterMetric: 'average',
			topAnswersLimit: 0,
		});
		expect(mapFilterChoicePatch('none', top)).toEqual({ filterMetric: 'none', topAnswersLimit: 0 });
	});

	it('brings back the last number when top answers is picked again', () => {
		const top = resolveMapFilter(null, { filterMetric: 'none', topAnswersLimit: 9 });

		expect(mapFilterChoicePatch('top', top).topAnswersLimit).toBe(9);
	});
});

describe('toLocalFilterFields', () => {
	it('writes every field, so the override replaces the shared filter whole', () => {
		const top = resolveMapFilter(null, { topAnswersLimit: 4 });

		expect(toLocalFilterFields(top)).toEqual({
			filterMetric: 'none',
			minConsensus: -1,
			minAverageEvaluation: -1,
			topAnswersLimit: 4,
		});
	});
});

describe('selectTopAnswerIds', () => {
	it('takes the N best answers by the question’s own metric', () => {
		const answers = [
			answer('a', { consensus: 0.1, evaluation: { sumPro: 9 } as Statement['evaluation'] }),
			answer('b', { consensus: 0.9, evaluation: { sumPro: 1 } as Statement['evaluation'] }),
			answer('c', { consensus: 0.5, evaluation: { sumPro: 5 } as Statement['evaluation'] }),
		];

		expect([...selectTopAnswerIds(answers, ResultsBy.consensus, 2)]).toEqual(['b', 'c']);
		expect([...selectTopAnswerIds(answers, ResultsBy.mostLiked, 2)]).toEqual(['a', 'c']);
	});

	it('ranks over the whole question, not per theme', () => {
		const answers = [
			answer('t1-low', { parentId: 'theme-1', consensus: 0.1 }),
			answer('t2-high', { parentId: 'theme-2', consensus: 0.8 }),
			answer('t2-mid', { parentId: 'theme-2', consensus: 0.6 }),
		];

		expect([...selectTopAnswerIds(answers, ResultsBy.consensus, 2)]).toEqual(['t2-high', 't2-mid']);
	});

	it('skips hidden answers, themes and answers an AI proposal stands in for', () => {
		const answers = [
			answer('hidden', { hide: true, consensus: 1 }),
			answer('theme', {
				isCluster: true,
				derivedByPipeline: 'topic-cluster',
				consensus: 1,
			} as Partial<Statement>),
			answer('proposal', {
				isCluster: true,
				derivedByPipeline: 'synthesis',
				integratedOptions: ['covered'],
				consensus: 0.3,
			} as Partial<Statement>),
			answer('covered', { consensus: 0.9 }),
			answer('plain', { consensus: 0.2 }),
		];

		expect([...selectTopAnswerIds(answers, ResultsBy.consensus, 5)]).toEqual(['proposal', 'plain']);
	});

	it('counts the originals again once their AI proposal is hidden', () => {
		const answers = [
			answer('proposal', {
				isCluster: true,
				derivedByPipeline: 'synthesis',
				integratedOptions: ['original'],
				hide: true,
			} as Partial<Statement>),
			answer('original', { consensus: 0.4 }),
		];

		expect([...selectTopAnswerIds(answers, ResultsBy.consensus, 5)]).toEqual(['original']);
	});

	it('breaks ties by id, as the server does, whatever the age or input order', () => {
		const answers = [
			answer('z-new', { consensus: 0.5, createdAt: 3000 }),
			answer('b', { consensus: 0.5, createdAt: 1000 }),
			answer('a-new', { consensus: 0.5, createdAt: 9000 }),
		];

		expect([...selectTopAnswerIds(answers, ResultsBy.consensus, 2)]).toEqual(['a-new', 'b']);
		expect([...selectTopAnswerIds([...answers].reverse(), ResultsBy.consensus, 2)]).toEqual([
			'a-new',
			'b',
		]);
	});

	it('leaves out questions placed under the question', () => {
		const answers = [answer('sub', { statementType: StatementType.question, consensus: 1 })];

		expect(selectTopAnswerIds(answers, ResultsBy.consensus, 3).size).toBe(0);
	});
});

describe('passesMapFilter', () => {
	const base = { minConsensus: 0.5, minAverageEvaluation: 0.2 };

	it('keeps only the top ids for top answers', () => {
		const top = new Set(['a']);

		expect(passesMapFilter(answer('a'), { choice: 'top', ...base }, top)).toBe(true);
		expect(passesMapFilter(answer('b'), { choice: 'top', ...base }, top)).toBe(false);
	});

	it('still filters by score for the score choices', () => {
		expect(
			passesMapFilter(answer('a', { consensus: 0.6 }), { choice: 'consensus', ...base }, null),
		).toBe(true);
		expect(
			passesMapFilter(answer('a', { consensus: 0.4 }), { choice: 'consensus', ...base }, null),
		).toBe(false);
		expect(passesMapFilter(answer('a'), { choice: 'none', ...base }, null)).toBe(true);
	});
});

describe('local filters', () => {
	beforeEach(() => localStorage.clear());

	it('loads a filter saved before top answers existed, as top answers off', () => {
		localStorage.setItem(
			'freedi_map_local_filter:q:u',
			JSON.stringify({ filterMetric: 'consensus', minConsensus: 0.3, minAverageEvaluation: -1 }),
		);

		const loaded = loadLocalFilter('q', 'u');

		expect(loaded).toEqual({
			filterMetric: 'consensus',
			minConsensus: 0.3,
			minAverageEvaluation: -1,
		});
		expect(resolveMapFilter(loaded, { topAnswersLimit: 6 }).choice).toBe('consensus');
	});

	it('keeps a local top-answers limit across a reload', () => {
		saveLocalFilter('q', 'u', {
			filterMetric: 'none',
			minConsensus: -1,
			minAverageEvaluation: -1,
			topAnswersLimit: 3,
		});

		const filter = resolveMapFilter(loadLocalFilter('q', 'u'), undefined);

		expect(filter).toMatchObject({ choice: 'top', topAnswersLimit: 3 });
	});
});
