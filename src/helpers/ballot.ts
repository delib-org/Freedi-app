import {
	CutoffBy,
	EvaluationUI,
	ResultsBy,
	ResultsSettings,
	Statement,
	StatementType,
	defaultResultsSettings,
} from '@freedi/shared-types';

/**
 * The ballot: which answers a question puts to a vote.
 *
 * Hosts make one choice (all / top / rated positively); the data model keeps it
 * in two fields, `inVotingGetOnlyResults` and `votingOptionsSource`.
 */
export type BallotScope = 'all' | 'top' | 'positivelyEvaluated';

export interface BallotScopeOption {
	value: BallotScope;
	label: string;
	hint: string;
}

/** i18n keys of the choice, shared by every screen that offers it. */
export const BALLOT_SCOPE_OPTIONS: ReadonlyArray<BallotScopeOption> = [
	{ value: 'all', label: 'Show all options', hint: 'Show all options' },
	{ value: 'top', label: 'ballot.topOnly', hint: 'ballot.topOnlyHint' },
	{
		value: 'positivelyEvaluated',
		label: 'Only options selected in the card-stack evaluation',
		hint: 'Options the group rated positively in the card-stack evaluation',
	},
];

export function isVotingQuestion(statement: Statement | undefined): boolean {
	return statement?.evaluationSettings?.evaluationUI === EvaluationUI.voting;
}

export function getBallotScope(statement: Statement | undefined): BallotScope {
	const settings = statement?.statementSettings;
	if (settings?.inVotingGetOnlyResults) return 'top';

	return settings?.votingOptionsSource ?? 'all';
}

/** Same metric the server ranks by (functions/src/evaluation/chosenOptionsSelection.ts). */
function score(answer: Statement, resultsBy: ResultsBy): number {
	switch (resultsBy) {
		case ResultsBy.mostLiked:
			return answer.evaluation?.sumPro ?? 0;
		case ResultsBy.averageLikesDislikes:
			return answer.evaluation?.sumEvaluations ?? 0;
		default:
			return answer.consensus ?? 0;
	}
}

/** The answers the question's "Which answers count as top" setting selects, best first. */
function topAnswers(answers: readonly Statement[], settings: ResultsSettings): Statement[] {
	const { resultsBy, numberOfResults, cutoffNumber } = settings;
	const cutoffBy = settings.cutoffBy || CutoffBy.topOptions;
	const ranked = [...answers].sort((a, b) => score(b, resultsBy) - score(a, resultsBy));

	if (cutoffBy === CutoffBy.aboveThreshold) {
		return ranked.filter((answer) => score(answer, resultsBy) > (cutoffNumber ?? 0));
	}
	if (cutoffBy === CutoffBy.all) return ranked;

	return ranked.slice(
		0,
		Math.ceil(numberOfResults || (defaultResultsSettings.numberOfResults ?? 0)),
	);
}

/**
 * The answers on the ballot, in reading order.
 *
 * An answer added after voting opened was never rated, so a narrowed ballot
 * would drop it the moment it was added. Those always join, after the rest.
 * With `neutralOrder` (results off) the order must not give away the ranking,
 * so it is oldest first.
 */
export function getBallot(
	statement: Statement | undefined,
	children: readonly Statement[],
	neutralOrder: boolean,
): Statement[] {
	const answers = children.filter(
		(child) => child.statementType === StatementType.option && !child.hide,
	);
	const settings = statement?.statementSettings;
	if (getBallotScope(statement) === 'all') return answers;

	const openedAt = statement?.questionSettings?.votingStartedAt ?? Infinity;
	const addedInVoting = answers.filter((answer) => answer.createdAt >= openedAt);
	let selected = answers.filter((answer) => answer.createdAt < openedAt);

	if (settings?.votingOptionsSource === 'positivelyEvaluated') {
		selected = selected.filter((answer) => (answer.consensus ?? 0) > 0);
	}
	if (settings?.inVotingGetOnlyResults) {
		selected = topAnswers(selected, statement?.resultsSettings ?? defaultResultsSettings);
	}

	const ballot = [...selected, ...addedInVoting];

	return neutralOrder ? ballot.sort((a, b) => a.createdAt - b.createdAt) : ballot;
}
