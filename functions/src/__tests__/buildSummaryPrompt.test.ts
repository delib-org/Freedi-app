import { Statement, buildGroupFacts } from '@freedi/shared-types';
import { buildSummaryPrompt, SUMMARY_MAX_WORDS } from '../fn_summarizeDiscussion';

interface TestSolution {
	statementId?: string;
	title: string;
	description?: string;
	consensus: number;
	averageEvaluation: number;
	numberOfEvaluators: number;
}

const question = { statementId: 'q', statement: 'What should we do?' } as unknown as Statement;
const solutions: TestSolution[] = [
	{
		title: 'Plant trees',
		description: 'In parks',
		consensus: 0.6,
		averageEvaluation: 0.5,
		numberOfEvaluators: 12,
	},
	{ title: 'Ban cars', consensus: 0.3, averageEvaluation: 0.2, numberOfEvaluators: 9 },
];
const divided = {
	statementId: 'd',
	statement: 'Tax cars',
	evaluation: { numberOfEvaluators: 10, numberOfProEvaluators: 4, numberOfConEvaluators: 4 },
} as unknown as Statement;

const group = buildGroupFacts({ raters: 20 });

describe('buildSummaryPrompt', () => {
	it('states the word limit for the whole summary', () => {
		const prompt = buildSummaryPrompt(question, solutions, group, undefined, 'en');

		expect(SUMMARY_MAX_WORDS).toBe(150);
		expect(prompt).toContain(`at most ${SUMMARY_MAX_WORDS} words`);
	});

	it('keeps the limit when a divided section is added', () => {
		const prompt = buildSummaryPrompt(question, solutions, group, undefined, 'en', [divided]);

		expect(prompt).toContain('including any section on where the group is divided');
	});

	it('adds the divided section only when dividedOptions is non-empty', () => {
		const withDivided = buildSummaryPrompt(question, solutions, group, undefined, 'en', [divided]);
		const without = buildSummaryPrompt(question, solutions, group, undefined, 'en');
		const empty = buildSummaryPrompt(question, solutions, group, undefined, 'en', []);

		expect(without).not.toContain('Where the Group Is Divided');
		expect(empty).toBe(without);
		expect(withDivided).toContain('## Where the Group Is Divided');
		expect(withDivided).toContain('**Tax cars** (4 for, 4 against, 10 voters)');
	});

	it('marks a divided option that is also selected, matched by statementId', () => {
		const selected = [{ ...solutions[0], statementId: 'd' }, solutions[1]];
		const prompt = buildSummaryPrompt(question, selected, group, undefined, 'en', [divided]);

		expect(prompt).toContain(
			'(4 for, 4 against, 10 voters) [selected above, but the group is split on it]',
		);
		expect(prompt).toContain('Present them as splits, not as agreements');
	});

	it('does not mark a divided option that is not selected', () => {
		const prompt = buildSummaryPrompt(question, solutions, group, undefined, 'en', [divided]);

		expect(prompt).not.toContain('[selected above');
	});

	it('gives each answer its raters and average rating, and never asks to quote the score', () => {
		const prompt = buildSummaryPrompt(question, solutions, group, undefined, 'he');

		expect(prompt).toContain('rated by 12 people, average rating +50 on a -100 to +100 scale');
		expect(prompt).toContain('## Who Took Part');
		expect(prompt).toContain('HOW TO TALK ABOUT AGREEMENT AND GROUP SIZE');
		expect(prompt).not.toMatch(/top score/i);
		expect(prompt).not.toMatch(/shows (strong|moderate|emerging) consensus/);
	});

	it('does not label five unanimous maximum ratings as moderate agreement', () => {
		const unanimous: TestSolution[] = [
			{ title: 'Plant trees', consensus: 0.33, averageEvaluation: 1, numberOfEvaluators: 5 },
		];
		const prompt = buildSummaryPrompt(
			question,
			unanimous,
			buildGroupFacts({ raters: 5 }),
			undefined,
			'he',
		);

		expect(prompt).toContain('rated by 5 people, average rating +100');
		expect(prompt).toContain('(very high)');
		expect(prompt).not.toContain('moderate consensus');
		expect(prompt).toContain('This is a SMALL group');
	});

	it('demands one language and the calibrated agreement level', () => {
		const prompt = buildSummaryPrompt(
			question,
			[{ title: 'A', consensus: 0.4885, averageEvaluation: 0.721, numberOfEvaluators: 34 }],
			group,
			undefined,
			'he',
		);

		expect(prompt).toContain('in Hebrew only');
		expect(prompt).toContain('(moderate)');
		expect(prompt).toContain('never a stronger one');
	});
});
