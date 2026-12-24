import {
	CutoffBy,
	ResultsBy,
	Statement,
	StatementType,
	combinedAnswerByOriginal,
	resolveVotedAnswer,
} from '@freedi/shared-types';
import { ballotVotes, getBallot, getBallotScope, standaloneAnswers } from '../ballot';

const OPENED_AT = 100;

function answer(statementId: string, consensus: number, createdAt: number, extra = {}): Statement {
	return {
		statementId,
		consensus,
		createdAt,
		statementType: StatementType.option,
		...extra,
	} as Statement;
}

function question(
	statementSettings: Statement['statementSettings'],
	resultsSettings?: Statement['resultsSettings'],
	votingStartedAt: number | undefined = OPENED_AT,
): Statement {
	return {
		statementId: 'q',
		statementSettings,
		resultsSettings,
		questionSettings: { votingStartedAt },
	} as Statement;
}

const topN = (numberOfResults: number) => ({
	resultsBy: ResultsBy.consensus,
	cutoffBy: CutoffBy.topOptions,
	numberOfResults,
});
const ids = (list: Statement[]) => list.map((item) => item.statementId);
const TOP = { inVotingGetOnlyResults: true };

const answers = [
	answer('low', -0.5, 1),
	answer('second', 0.5, 2),
	answer('best', 0.9, 3),
	answer('third', 0.1, 4),
];

describe('getBallotScope', () => {
	it.each([
		[undefined, 'all'],
		[{ votingOptionsSource: 'all' as const }, 'all'],
		[{ votingOptionsSource: 'positivelyEvaluated' as const }, 'positivelyEvaluated'],
		[TOP, 'top'],
	])('%o reads as %s', (settings, scope) => {
		expect(getBallotScope(question(settings))).toBe(scope);
	});
});

describe('getBallot', () => {
	it('lists every answer by default', () => {
		expect(ids(getBallot(question(undefined), answers, false))).toEqual(ids(answers));
	});

	it('never lists messages, sub-questions or hidden answers', () => {
		const children = [
			...answers,
			answer('message', 1, 5, { statementType: StatementType.statement }),
			answer('sub-question', 1, 6, { statementType: StatementType.question }),
			answer('hidden', 1, 7, { hide: true }),
		];
		expect(ids(getBallot(question(undefined), children, false))).toEqual(ids(answers));
		expect(ids(getBallot(question(TOP, topN(1)), children, false))).toEqual(['best']);
	});

	it('keeps the top answers, best first', () => {
		expect(ids(getBallot(question(TOP, topN(2)), answers, false))).toEqual(['best', 'second']);
	});

	it('orders the same answers oldest first while results are off', () => {
		expect(ids(getBallot(question(TOP, topN(2)), answers, true))).toEqual(['second', 'best']);
	});

	it('defaults to five, like the marks on the cards', () => {
		const many = Array.from({ length: 8 }, (_, i) => answer(`a${i}`, i / 10, i));
		expect(getBallot(question(TOP), many, false)).toHaveLength(5);
	});

	it('follows a minimum-score cutoff', () => {
		const settings = {
			resultsBy: ResultsBy.consensus,
			cutoffBy: CutoffBy.aboveThreshold,
			cutoffNumber: 0.4,
		};
		expect(ids(getBallot(question(TOP, settings), answers, false))).toEqual(['best', 'second']);
	});

	it('follows the metric the host scores by', () => {
		const liked = [
			answer('agreed', 0.9, 1, { evaluation: { sumPro: 1 } }),
			answer('liked', 0.1, 2, { evaluation: { sumPro: 9 } }),
		];
		const settings = { ...topN(1), resultsBy: ResultsBy.mostLiked };
		expect(ids(getBallot(question(TOP, settings), liked, false))).toEqual(['liked']);
	});

	it('keeps only positively rated answers', () => {
		const scoped = question({ votingOptionsSource: 'positivelyEvaluated' });
		expect(ids(getBallot(scoped, answers, false))).toEqual(['second', 'best', 'third']);
	});

	it('adds answers written during the vote without pushing a top answer out', () => {
		const children = [...answers, answer('new', 1, OPENED_AT + 1)];
		expect(ids(getBallot(question(TOP, topN(2)), children, false))).toEqual([
			'best',
			'second',
			'new',
		]);
	});

	it('leaves the list it was given untouched', () => {
		getBallot(question(TOP, topN(2)), answers, true);
		expect(ids(answers)).toEqual(['low', 'second', 'best', 'third']);
	});
});

describe('combined answers', () => {
	const combined = (id: string, originals: string[], createdAt = 50, extra = {}) =>
		answer(id, 0.7, createdAt, {
			isCluster: true,
			derivedByPipeline: 'synthesis',
			integratedOptions: originals,
			...extra,
		});
	const theme = answer('theme', 1, 5, {
		isCluster: true,
		derivedByPipeline: 'topic-cluster',
		integratedOptions: ['best', 'low'],
	});

	it('stands in for its originals on the ballot', () => {
		const children = [...answers, combined('both', ['best', 'second'])];
		expect(ids(getBallot(question(undefined), children, false))).toEqual(['low', 'third', 'both']);
	});

	it('gives the originals back when it is hidden', () => {
		const children = [...answers, combined('both', ['best', 'second'], 50, { hide: true })];
		expect(ids(getBallot(question(undefined), children, false))).toEqual(ids(answers));
	});

	it('a theme is never on the ballot and replaces nothing', () => {
		expect(ids(getBallot(question(undefined), [...answers, theme], false))).toEqual(ids(answers));
	});

	it('made during the vote from older answers, still has to be a top answer', () => {
		const children = [
			...answers,
			combined('weak', ['low', 'third'], OPENED_AT + 5, { consensus: -0.2 }),
		];
		expect(ids(getBallot(question(TOP, topN(2)), children, false))).toEqual(['best', 'second']);
	});

	it('made from answers added during the vote, joins as they did', () => {
		const children = [
			...answers,
			answer('new1', 0, OPENED_AT + 1),
			answer('new2', 0, OPENED_AT + 2),
			combined('new', ['new1', 'new2'], OPENED_AT + 5),
		];
		expect(ids(getBallot(question(TOP, topN(1)), children, false))).toEqual(['best', 'new']);
	});

	it('keeps hidden answers within the reach of the host, but not its originals', () => {
		const children = [
			...answers,
			answer('off', 0, 9, { hide: true }),
			combined('both', ['best', 'second']),
		];
		expect(ids(standaloneAnswers(children))).toEqual(['low', 'third', 'off', 'both']);
	});

	it('collects the votes of its originals, and drops votes for what left the ballot', () => {
		const children = [...answers, combined('both', ['best', 'second'])];
		const owners = combinedAnswerByOriginal(children);
		const ballot = getBallot(question(undefined), children, false);
		const votes = ballotVotes({ best: 2, second: 3, both: 1, low: 4, gone: 9 }, ballot, owners);

		expect(votes).toEqual({ both: 6, low: 4, third: 0 });
		expect(resolveVotedAnswer('best', owners)).toBe('both');
		expect(resolveVotedAnswer('none', owners)).toBe('none');
	});

	it('survives two combined answers that list each other', () => {
		const owners = combinedAnswerByOriginal([combined('x', ['y']), combined('y', ['x'])]);
		expect(() => resolveVotedAnswer('x', owners)).not.toThrow();
	});
});
