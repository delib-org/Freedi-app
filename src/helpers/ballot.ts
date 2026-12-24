import {
	CutoffBy,
	EvaluationUI,
	ResultsBy,
	ResultsSettings,
	Statement,
	StatementType,
	defaultResultsSettings,
	combinedAnswerByOriginal,
	foldVotes,
	isTheme,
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
	{ value: 'all', label: 'ballot.all', hint: 'ballot.all' },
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
export function answerScore(answer: Statement, resultsBy: ResultsBy): number {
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
	const ranked = [...answers].sort((a, b) => answerScore(b, resultsBy) - answerScore(a, resultsBy));

	if (cutoffBy === CutoffBy.aboveThreshold) {
		return ranked.filter((answer) => answerScore(answer, resultsBy) > (cutoffNumber ?? 0));
	}
	if (cutoffBy === CutoffBy.all) return ranked;

	return ranked.slice(
		0,
		Math.ceil(numberOfResults || (defaultResultsSettings.numberOfResults ?? 0)),
	);
}

/** Answers that stand for themselves, hidden ones included: what a host can put in or take out. */
export function standaloneAnswers(children: readonly Statement[]): Statement[] {
	const owners = combinedAnswerByOriginal(children);

	return children.filter(
		(child) =>
			child.statementType === StatementType.option &&
			!isTheme(child) &&
			!owners.has(child.statementId),
	);
}

/**
 * Votes per ballot answer. Everyone holds one vote per question, so the votes
 * for the originals of a combined answer simply add up; votes for an answer
 * that left the ballot are not part of the total.
 */
export function ballotVotes(
	votesById: Readonly<Record<string, number>>,
	ballot: readonly Statement[],
	owners: ReadonlyMap<string, string>,
): Record<string, number> {
	const votes = foldVotes(votesById, owners);

	return Object.fromEntries(
		ballot.map((answer) => [answer.statementId, votes[answer.statementId] ?? 0]),
	);
}

/**
 * When an answer's content arrived. A combined answer is as old as its oldest
 * original: combining answers during the vote must not put them on a narrowed
 * ballot they did not qualify for.
 */
function arrivedAt(answer: Statement, createdAtById: ReadonlyMap<string, number>): number {
	if (!answer.isCluster) return answer.createdAt;
	const originals = (answer.integratedOptions ?? []).map((id) => createdAtById.get(id) ?? 0);

	return originals.length > 0 ? Math.min(...originals) : answer.createdAt;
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
	const answers = standaloneAnswers(children).filter((answer) => !answer.hide);
	const settings = statement?.statementSettings;
	if (getBallotScope(statement) === 'all') return answers;

	const openedAt = statement?.questionSettings?.votingStartedAt ?? Infinity;
	const createdAtById = new Map(children.map((child) => [child.statementId, child.createdAt]));
	const isLate = (answer: Statement): boolean => arrivedAt(answer, createdAtById) >= openedAt;
	const addedInVoting = answers.filter(isLate);
	let selected = answers.filter((answer) => !isLate(answer));

	if (settings?.votingOptionsSource === 'positivelyEvaluated') {
		selected = selected.filter((answer) => (answer.consensus ?? 0) > 0);
	}
	if (settings?.inVotingGetOnlyResults) {
		selected = topAnswers(selected, statement?.resultsSettings ?? defaultResultsSettings);
	}

	const ballot = [...selected, ...addedInVoting];

	return neutralOrder ? ballot.sort((a, b) => a.createdAt - b.createdAt) : ballot;
}
