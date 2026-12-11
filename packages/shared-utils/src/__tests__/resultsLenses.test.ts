import {
	CutoffBy,
	Role,
	SortType,
	StatementType,
	type ResultsSettings,
	type Statement,
} from '@freedi/shared-types';
import {
	MC_RESULTS_LIMIT,
	areResultsHiddenFromParticipants,
	bandOf,
	defaultLensOf,
	lensesAgree,
	rankForLens,
	readingOf,
	toDisplayScore,
	type LensInput,
} from '../resultsLenses';

interface Seed {
	score?: number;
	agreement?: number;
	raters?: number;
	average?: number;
	createdAt?: number;
	extra?: Partial<Statement>;
}

function answer(id: string, seed: Seed = {}): Statement {
	return {
		statementId: id,
		statement: `answer ${id}`,
		statementType: StatementType.option,
		parentId: 'q',
		createdAt: seed.createdAt ?? 1,
		consensus: seed.score ?? 0,
		evaluation: {
			numberOfEvaluators: seed.raters ?? 0,
			averageEvaluation: seed.average ?? 0,
			...(seed.agreement !== undefined ? { agreement: seed.agreement } : {}),
		},
		...seed.extra,
	} as Statement;
}

function question(extra: Partial<Statement> = {}): Statement {
	return {
		statementId: 'q',
		statement: 'Q',
		statementType: StatementType.question,
		...extra,
	} as Statement;
}

function ids(list: { statementId: string }[]): string[] {
	return list.map((item) => item.statementId);
}

function input(children: Statement[], q?: Statement): LensInput {
	return { question: q ?? question(), children };
}

describe('score helpers', () => {
	it('shows scores as whole numbers and never -0', () => {
		expect(toDisplayScore(0.426)).toBe(43);
		expect(toDisplayScore(-0.001)).toBe(0);
		expect(toDisplayScore(5)).toBe(100);
	});

	it('gives a band only from three raters on', () => {
		expect(bandOf(0.9, 2)).toBeUndefined();
		expect(bandOf(0.6, 3)).toBe('broad');
		expect(bandOf(0.3, 3)).toBe('partial');
		expect(bandOf(0, 3)).toBe('split');
		expect(bandOf(-0.2, 3)).toBe('opposition');
	});
});

describe('Freedi lens (main)', () => {
	it('puts rated answers first by agreement, unrated ones after in creation order', () => {
		const children = [
			answer('late', { createdAt: 9 }),
			answer('low', { score: 0.1, raters: 4 }),
			answer('early', { createdAt: 2 }),
			answer('high', { score: 0.8, raters: 5 }),
		];

		const ranking = rankForLens('main', input(children));

		expect(ids(ranking.answers)).toEqual(['high', 'low', 'early', 'late']);
	});

	it('scores by agreement when it is not zero, else by consensus', () => {
		const children = [
			answer('a', { score: 0.2, agreement: 0.9, raters: 3 }),
			answer('b', { score: 0.5, agreement: 0, raters: 3 }),
		];

		const ranking = rankForLens('main', input(children));

		expect(ids(ranking.answers)).toEqual(['a', 'b']);
		expect(ranking.answers[1].score).toBe(0.5);
	});

	it('leaves out hidden answers and topic clusters, keeps syntheses and originals', () => {
		const children = [
			answer('hidden', { score: 0.9, raters: 3, extra: { hide: true } }),
			answer('theme', {
				score: 0.9,
				raters: 3,
				extra: { isCluster: true, derivedByPipeline: 'topic-cluster' },
			}),
			answer('synth', {
				score: 0.6,
				raters: 3,
				extra: { isCluster: true, derivedByPipeline: 'synthesis', integratedOptions: ['orig'] },
			}),
			answer('orig', { score: 0.4, raters: 3 }),
		];

		const ranking = rankForLens('main', input(children));

		expect(ids(ranking.answers)).toEqual(['synth', 'orig']);
		expect(ranking.hiddenCount).toBe(1);
	});

	it('ignores children that are not answers', () => {
		const comment = {
			...answer('c', { score: 1, raters: 9 }),
			statementType: StatementType.statement,
		};

		expect(ids(rankForLens('main', input([comment, answer('a')])).answers)).toEqual(['a']);
	});

	it('marks the top N as the leading group, only among rated answers', () => {
		const settings = { cutoffBy: CutoffBy.topOptions, numberOfResults: 2 } as ResultsSettings;
		const children = [
			answer('a', { score: 0.9, raters: 3 }),
			answer('b', { score: 0.7, raters: 3 }),
			answer('c', { score: 0.5, raters: 3 }),
			answer('d'),
		];

		const ranking = rankForLens('main', input(children, question({ resultsSettings: settings })));

		expect(ranking.leadingCount).toBe(2);
		expect(ranking.answers.map((item) => item.leading)).toEqual([true, true, false, false]);
	});

	it('leading group above a threshold, and every rated answer', () => {
		const children = [
			answer('a', { score: 0.9, raters: 3 }),
			answer('b', { score: 0.3, raters: 3 }),
			answer('c'),
		];
		const above = { cutoffBy: CutoffBy.aboveThreshold, cutoffNumber: 0.5 } as ResultsSettings;
		const all = { cutoffBy: CutoffBy.all } as ResultsSettings;

		expect(
			rankForLens('main', input(children, question({ resultsSettings: above }))).leadingCount,
		).toBe(1);
		expect(
			rankForLens('main', input(children, question({ resultsSettings: all }))).leadingCount,
		).toBe(2);
	});

	it('uses the shared default (top 5) when the question has no results settings', () => {
		const children = Array.from({ length: 7 }, (_, i) =>
			answer(`a${i}`, { score: 0.9 - i / 10, raters: 3 }),
		);

		expect(rankForLens('main', input(children)).leadingCount).toBe(5);
	});

	it('flags too few raters per answer', () => {
		const ranking = rankForLens('main', input([answer('a', { score: 0.5, raters: 2 })]));

		expect(ranking.answers[0].tooFew).toBe(true);
		expect(ranking.answers[0].band).toBeUndefined();
	});
});

describe('Mass Consensus lens', () => {
	it('sorts by agreement and breaks ties with more raters, unrated mixed in by score', () => {
		const children = [
			answer('few', { score: 0.5, raters: 3 }),
			answer('many', { score: 0.5, raters: 9 }),
			answer('zero'),
			answer('top', { score: 0.1, agreement: 0.8, raters: 4 }),
		];

		const ranking = rankForLens('massConsensus', input(children));

		expect(ids(ranking.answers)).toEqual(['top', 'many', 'few', 'zero']);
	});

	it('uses agreement even when it is zero (not the Main fallback)', () => {
		const children = [
			answer('a', { score: 0.7, agreement: 0, raters: 3 }),
			answer('b', { score: 0.1, agreement: 0.2, raters: 3 }),
		];

		expect(ids(rankForLens('massConsensus', input(children)).answers)).toEqual(['b', 'a']);
	});

	it('leaves out originals merged into a live synthesis, and hidden answers', () => {
		const children = [
			answer('synth', {
				score: 0.5,
				raters: 3,
				extra: { isCluster: true, derivedByPipeline: 'synthesis', integratedOptions: ['m1', 'm2'] },
			}),
			answer('m1', { score: 0.9, raters: 3 }),
			answer('m2', { score: 0.8, raters: 3 }),
			answer('solo', { score: 0.4, raters: 3 }),
			answer('gone', { score: 1, raters: 3, extra: { hide: true } }),
		];

		const ranking = rankForLens('massConsensus', input(children));

		expect(ids(ranking.answers)).toEqual(['synth', 'solo']);
	});

	it('brings the originals back when the synthesis is hidden', () => {
		const children = [
			answer('synth', {
				extra: {
					hide: true,
					isCluster: true,
					derivedByPipeline: 'synthesis',
					integratedOptions: ['m1'],
				},
			}),
			answer('m1', { score: 0.9, raters: 3 }),
		];

		expect(ids(rankForLens('massConsensus', input(children)).answers)).toEqual(['m1']);
	});

	it('lists the first 100 and counts the rest', () => {
		const children = Array.from({ length: MC_RESULTS_LIMIT + 5 }, (_, i) =>
			answer(`a${i}`, { score: 1 - i / 1000, raters: 3 }),
		);

		const ranking = rankForLens('massConsensus', input(children));

		expect(ranking.answers).toHaveLength(MC_RESULTS_LIMIT);
		expect(ranking.omittedCount).toBe(5);
	});
});

describe('Join lens', () => {
	const settings = (extra: Partial<NonNullable<Statement['statementSettings']>>) =>
		question({ statementSettings: extra as Statement['statementSettings'] });

	it('ranks by consensus by default and counts activists and organizers', () => {
		const children = [
			answer('a', { score: 0.2, raters: 3 }),
			answer('b', {
				score: 0.6,
				raters: 3,
				extra: {
					joined: [{ uid: '1' }, { uid: '2' }] as Statement['joined'],
					organizers: [{ uid: '3' }] as Statement['organizers'],
				},
			}),
		];

		const ranking = rankForLens('join', input(children));

		expect(ids(ranking.answers)).toEqual(['b', 'a']);
		expect(ranking.answers[0].activists).toBe(2);
		expect(ranking.answers[0].organizers).toBe(1);
		expect(ranking.note).toBeNull();
	});

	it('ranks by average evaluation when the question says so', () => {
		const children = [
			answer('a', { score: 0.9, average: 0.1, raters: 3 }),
			answer('b', { score: 0.1, average: 0.8, raters: 3 }),
		];

		const ranking = rankForLens(
			'join',
			input(children, settings({ defaultSortType: SortType.averageEvaluation })),
		);

		expect(ids(ranking.answers)).toEqual(['b', 'a']);
	});

	it('falls back to consensus and says so for random and newest', () => {
		const children = [
			answer('a', { score: 0.1, raters: 3, createdAt: 9 }),
			answer('b', { score: 0.9, raters: 3, createdAt: 1 }),
		];

		const random = rankForLens(
			'join',
			input(children, settings({ defaultSortType: SortType.random })),
		);
		const newest = rankForLens(
			'join',
			input(children, settings({ defaultSortType: SortType.newest })),
		);

		expect(ids(random.answers)).toEqual(['b', 'a']);
		expect(random.note).toBe('randomFallback');
		expect(ids(newest.answers)).toEqual(['b', 'a']);
		expect(newest.note).toBe('newestFallback');
	});

	it('follows the facilitator manual order, with the rest after by consensus', () => {
		const children = [
			answer('a', { score: 0.9, raters: 3 }),
			answer('b', { score: 0.1, raters: 3 }),
			answer('c', { score: 0.5, raters: 3 }),
		];

		const ranking = rankForLens(
			'join',
			input(children, settings({ manualOptionOrder: ['b'], defaultSortType: SortType.random })),
		);

		expect(ids(ranking.answers)).toEqual(['b', 'a', 'c']);
		expect(ranking.manualOrder).toBe(true);
		expect(ranking.note).toBeNull();
	});

	it('leaves out failed and hidden answers and lists the facilitator answers apart, newest first', () => {
		const children = [
			answer('crowd', { score: 0.5, raters: 3 }),
			answer('failed', { extra: { joinStatus: 'failed' } }),
			answer('hidden', { extra: { hide: true } }),
			answer('org1', { createdAt: 1, extra: { creatorRole: Role.admin } }),
			answer('org2', { createdAt: 5, extra: { creatorRole: Role.admin } }),
		];

		const ranking = rankForLens('join', input(children));

		expect(ids(ranking.answers)).toEqual(['crowd']);
		expect(ids(ranking.facilitatorAnswers)).toEqual(['org2', 'org1']);
	});

	it('hides originals inside a cluster when condensation is clusters-only (the default when on)', () => {
		const children = [
			answer('cluster', {
				score: 0.5,
				raters: 3,
				extra: { isCluster: true, integratedOptions: ['m1'] },
			}),
			answer('m1', { score: 0.9, raters: 3 }),
			answer('solo', { score: 0.2, raters: 3 }),
		];
		const on = settings({ condensation: { enabled: true } } as never);
		const both = settings({
			condensation: { enabled: true, visibility: { join: 'both' } },
		} as never);

		expect(ids(rankForLens('join', input(children, on)).answers)).toEqual(['cluster', 'solo']);
		expect(ids(rankForLens('join', input(children, both)).answers)).toEqual([
			'm1',
			'cluster',
			'solo',
		]);
		expect(ids(rankForLens('join', input(children)).answers)).toEqual(['m1', 'cluster', 'solo']);
	});

	it('filters by the threshold only when the facilitator chose it, and keeps pinned answers', () => {
		const children = [
			answer('hi', { score: 0.8, raters: 3 }),
			answer('lo', { score: 0.1, raters: 3 }),
			answer('pinned', { score: 0.05, raters: 3, extra: { forceShow: true } }),
		];
		const above = question({
			resultsSettings: { cutoffBy: CutoffBy.aboveThreshold, cutoffNumber: 0.5 } as ResultsSettings,
		});
		const top = question({
			resultsSettings: { cutoffBy: CutoffBy.topOptions, numberOfResults: 1 } as ResultsSettings,
		});

		expect(ids(rankForLens('join', input(children, above)).answers)).toEqual(['hi', 'pinned']);
		expect(ids(rankForLens('join', input(children, top)).answers)).toEqual(['hi', 'lo', 'pinned']);
	});
});

describe('across lenses', () => {
	it('says the three orders agree on a plain question', () => {
		const children = [
			answer('a', { score: 0.8, raters: 4 }),
			answer('b', { score: 0.4, raters: 4 }),
		];

		expect(lensesAgree(input(children))).toBe(true);
	});

	it('says they differ when a synthesis merges originals', () => {
		const children = [
			answer('synth', {
				score: 0.1,
				raters: 3,
				extra: { isCluster: true, derivedByPipeline: 'synthesis', integratedOptions: ['m1'] },
			}),
			answer('m1', { score: 0.9, raters: 3 }),
		];

		expect(lensesAgree(input(children))).toBe(false);
	});

	it('opens in the activity tool lens, Freedi when the tool has none', () => {
		expect(defaultLensOf('join')).toBe('join');
		expect(defaultLensOf('massConsensus')).toBe('massConsensus');
		expect(defaultLensOf('sign')).toBe('main');
		expect(defaultLensOf(undefined)).toBe('main');
	});

	it('reads a question: none, unrated, too early, readable', () => {
		const lens = (children: Statement[]) => readingOf(rankForLens('main', input(children)));

		expect(lens([])).toBe('noAnswers');
		expect(lens([answer('a')])).toBe('noneRated');
		expect(lens([answer('a', { raters: 2, score: 0.5 })])).toBe('tooEarly');
		expect(lens([answer('a', { raters: 3, score: 0.5 })])).toBe('readable');
	});

	it('knows when live results are off for participants', () => {
		expect(areResultsHiddenFromParticipants(question())).toBe(false);
		expect(
			areResultsHiddenFromParticipants(
				question({
					statementSettings: { showEvaluation: false } as Statement['statementSettings'],
				}),
			),
		).toBe(true);
	});
});
