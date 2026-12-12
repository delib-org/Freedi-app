import {
	GROUP_SIZE,
	GroupWording,
	QUESTION_GROUP_WORDING,
	buildGroupFacts,
	countRaters,
	describeAnswerRating,
	groupFactLines,
	groupReachRules,
	renderAgreementRules,
	renderGroupFacts,
} from '../groupFacts';

describe('groupFacts', () => {
	describe('when N is declared and everyone rated', () => {
		const facts = buildGroupFacts({ raters: 5, declaredPopulation: 5 });

		it('reads the raters as most of the group, and still a small one', () => {
			expect(facts.coverage).toBe('most');
			expect(facts.isSmallGroup).toBe(true);
		});

		it('states the declared size and lets the summary speak about the group', () => {
			expect(renderGroupFacts(facts)).toContain(
				'Declared group size: 5 people. 5 of 5 rated; 0 have not rated yet.',
			);
			const rules = renderAgreementRules(facts);
			expect(rules).toContain('you may speak about "the group" plainly');
			expect(rules).toContain('all 5 participants rated this highly');
			expect(rules).toContain('State plainly that this is a small group');
		});
	});

	describe('when N is declared and only part of the group rated', () => {
		const facts = buildGroupFacts({ raters: 12, declaredPopulation: 40 });

		it('reads the raters as part of the group', () => {
			expect(facts.coverage).toBe('part');
			expect(facts.isSmallGroup).toBe(false);
		});

		it('asks for "how many of how many" and that the rest have not weighed in', () => {
			expect(renderGroupFacts(facts)).toContain('12 of 40 rated; 28 have not rated yet.');
			const rules = renderAgreementRules(facts);
			expect(rules).toContain('12 of 40 rated and that the rest have not weighed in yet');
			expect(rules).not.toContain('small group');
		});
	});

	describe('when no N is declared', () => {
		const facts = buildGroupFacts({ raters: 5 });

		it('has no declared population', () => {
			expect(facts.coverage).toBe('undefined');
			expect(facts.declaredPopulation).toBeUndefined();
		});

		it('says the group size is not defined and forbids generalising', () => {
			expect(renderGroupFacts(facts)).toContain('Declared group size: NOT DEFINED');
			const rules = renderAgreementRules(facts);
			expect(rules).toContain('5 people rated');
			expect(rules).toContain('it is unknown how representative this is');
			expect(rules).toContain('Do not generalise to a wider public');
		});

		it('treats a zero or invalid N as not declared', () => {
			expect(buildGroupFacts({ raters: 5, declaredPopulation: 0 }).coverage).toBe('undefined');
			expect(buildGroupFacts({ raters: 5, declaredPopulation: NaN }).coverage).toBe('undefined');
		});
	});

	describe('when N is much larger than the raters', () => {
		const facts = buildGroupFacts({ raters: 40, declaredPopulation: 5000 });

		it('reads the raters as a sample', () => {
			expect(facts.coverage).toBe('sample');
		});

		it('asks for an indication from a sample, not the position of the population', () => {
			const rules = renderAgreementRules(facts);
			expect(rules).toContain('a small sample of a population of 5000');
			expect(rules).toContain('NOT as the position of the population');
		});
	});

	describe('coverage thresholds', () => {
		it('switches to "most" at the named share', () => {
			const atThreshold = Math.ceil(100 * GROUP_SIZE.MOST_OF_GROUP_MIN_SHARE);
			expect(buildGroupFacts({ raters: atThreshold, declaredPopulation: 100 }).coverage).toBe(
				'most',
			);
			expect(buildGroupFacts({ raters: atThreshold - 1, declaredPopulation: 100 }).coverage).toBe(
				'part',
			);
		});

		it('switches to "sample" below the named share', () => {
			const atThreshold = 100 * GROUP_SIZE.SAMPLE_MAX_SHARE;
			expect(buildGroupFacts({ raters: atThreshold, declaredPopulation: 100 }).coverage).toBe(
				'part',
			);
			expect(buildGroupFacts({ raters: atThreshold - 1, declaredPopulation: 100 }).coverage).toBe(
				'sample',
			);
		});

		it('calls a group small only below the named number of raters', () => {
			const limit = GROUP_SIZE.SMALL_GROUP_MAX_RATERS;
			expect(buildGroupFacts({ raters: limit - 1 }).isSmallGroup).toBe(true);
			expect(buildGroupFacts({ raters: limit }).isSmallGroup).toBe(false);
		});

		it('keeps "most" when more people rated than the declared N', () => {
			expect(buildGroupFacts({ raters: 8, declaredPopulation: 5 }).coverage).toBe('most');
			expect(renderGroupFacts(buildGroupFacts({ raters: 8, declaredPopulation: 5 }))).toContain(
				'0 have not rated yet',
			);
		});
	});

	describe('rules that always apply', () => {
		it.each([
			buildGroupFacts({ raters: 5, declaredPopulation: 5 }),
			buildGroupFacts({ raters: 12, declaredPopulation: 40 }),
			buildGroupFacts({ raters: 5 }),
			buildGroupFacts({ raters: 40, declaredPopulation: 5000 }),
		])('forbid quoting the score and mislabelling unanimity (%#)', (facts) => {
			const rules = renderAgreementRules(facts);
			expect(rules).toContain('NEVER show the internal ranking score');
			expect(rules).toContain('Never call it "medium", "moderate" or "partial"');
			expect(rules).toContain('apply in the output language');
		});
	});

	describe('entered counter', () => {
		it('is shown when it is at least the number of raters', () => {
			const facts = buildGroupFacts({ raters: 5, entered: 9 });
			expect(renderGroupFacts(facts)).toContain('People who opened the question: 9');
		});

		it('is dropped when it is stale (below the raters) or missing', () => {
			expect(buildGroupFacts({ raters: 5, entered: 3 }).entered).toBeUndefined();
			expect(renderGroupFacts(buildGroupFacts({ raters: 5 }))).not.toContain('opened');
		});
	});

	describe('countRaters', () => {
		it('uses the question counter when present', () => {
			expect(countRaters(7, [{ numberOfEvaluators: 3 }])).toBe(7);
		});

		it('falls back to the most-rated answer when the counter is missing', () => {
			expect(countRaters(0, [{ numberOfEvaluators: 3 }, { numberOfEvaluators: 5 }])).toBe(5);
			expect(countRaters(undefined, [])).toBe(0);
		});
	});

	describe('describeAnswerRating', () => {
		it('shows raters and the average on the -100..+100 scale, score marked internal', () => {
			const text = describeAnswerRating({
				consensus: 0.33,
				averageEvaluation: 1,
				numberOfEvaluators: 5,
			});
			expect(text).toBe(
				'rated by 5 people, average rating +100 on a -100 to +100 scale (very high); internal ranking score 0.33, not for readers',
			);
		});

		it.each([
			[0.9, '+90', 'very high'],
			// Real answers of 26-34 raters: scores 0.57, 0.52 and 0.49.
			[0.846, '+85', 'high'],
			[0.75, '+75', 'high'],
			[0.721, '+72', 'moderate'],
			[0.5, '+50', 'moderate'],
			[0.2, '+20', 'low'],
			[0, '0', 'mixed'],
			[-0.4, '-40', 'negative'],
		])('labels an average of %s as %s (%s)', (average, shown, level) => {
			const text = describeAnswerRating({
				consensus: 0,
				averageEvaluation: average,
				numberOfEvaluators: 1,
			});
			expect(text).toContain(`rated by 1 person, average rating ${shown} `);
			expect(text).toContain(`(${level})`);
		});
	});

	describe('wording of another app', () => {
		const documentWording: GroupWording = {
			acted: 'responded to the document',
			verb: 'responded',
			actors: 'respondents',
			opened: 'visited the document',
			population: 'Declared group size',
			populationUnknown: 'Nobody stated how many people this document concerns.',
			unanimousExample: 'responded',
		};

		it('keeps the facts and swaps only the words', () => {
			const lines = groupFactLines(
				buildGroupFacts({ raters: 4, declaredPopulation: 30, entered: 12 }),
				documentWording,
			);
			expect(lines).toEqual([
				'- People who responded to the document: 4.',
				'- Declared group size: 30 people. 4 of 30 responded; 26 have not responded yet.',
				'- People who visited the document: 12 (not all of them responded).',
				'- This is a SMALL group (fewer than 10 respondents).',
			]);
		});

		it('says in its own words that the size is not defined', () => {
			const lines = groupFactLines(buildGroupFacts({ raters: 20 }), documentWording);
			expect(lines[1]).toBe(
				'- Declared group size: NOT DEFINED. Nobody stated how many people this document concerns.',
			);
		});

		it('defaults to the wording of a rated question', () => {
			const facts = buildGroupFacts({ raters: 12, declaredPopulation: 40 });
			expect(groupFactLines(facts)).toEqual(groupFactLines(facts, QUESTION_GROUP_WORDING));
		});
	});

	describe('groupReachRules', () => {
		it('gives the coverage rule and, for a small group, the small-group rule', () => {
			const rules = groupReachRules(buildGroupFacts({ raters: 5 }));
			expect(rules).toHaveLength(2);
			expect(rules[0]).toContain('The group size is not defined');
			expect(rules[1]).toContain('State plainly that this is a small group');
			expect(rules[1]).toContain('"the public"');
		});

		it('gives only the coverage rule for a larger group', () => {
			const rules = groupReachRules(buildGroupFacts({ raters: 40, declaredPopulation: 5000 }));
			expect(rules).toHaveLength(1);
			expect(rules[0]).toContain('The 40 raters are a small sample of a population of 5000');
		});

		it('is what the agreement rules are built on', () => {
			const facts = buildGroupFacts({ raters: 12, declaredPopulation: 40 });
			for (const rule of groupReachRules(facts)) {
				expect(renderAgreementRules(facts)).toContain(rule);
			}
		});
	});
});
