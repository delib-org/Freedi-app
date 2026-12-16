import { useEffect, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import { CutoffBy, ResultsBy, Statement, defaultResultsSettings } from '@freedi/shared-types';
import { getBallot, getBallotScope } from '@/helpers/ballot';
import { statementSubsSelector } from '@/redux/statements/statementsSlice';
import { canParticipantsAddAnswers } from '../components/questionScreen/questionScreenLogic';
import { useRankedAnswers } from './useRankedAnswers';

/**
 * How many of the best-rated answers settle the ballot, or undefined when only
 * reading every answer does (no cutoff by count, another metric, or answers
 * that joined during the vote and rank anywhere).
 */
function answersThatSettleBallot(statement: Statement): number | undefined {
	const settings = statement.resultsSettings ?? defaultResultsSettings;
	const isTopByConsensus =
		getBallotScope(statement) === 'top' &&
		settings.resultsBy === ResultsBy.consensus &&
		(settings.cutoffBy || CutoffBy.topOptions) === CutoffBy.topOptions;
	if (!isTopByConsensus || canParticipantsAddAnswers(statement)) return undefined;

	return Math.ceil(settings.numberOfResults || (defaultResultsSettings.numberOfResults ?? 0));
}

/**
 * The answers on this question's ballot. The question page keeps only its
 * newest children in the store, so this pages in the rest: everyone must vote
 * on the same ballot, however long the question has been running.
 */
export function useBallot(statement: Statement | undefined, neutralOrder: boolean): Statement[] {
	const statementId = statement?.statementId;
	const childrenSelector = useMemo(() => statementSubsSelector(statementId), [statementId]);
	const children = useSelector(childrenSelector);
	const { rankedIds, hasMore, isLoading, loadMore } = useRankedAnswers(statementId, !!statement);
	// `loadMore` changes with the page cursor, so a failed page is not retried in a loop.
	const requestedRef = useRef<(() => void) | undefined>(undefined);

	const enough = statement && answersThatSettleBallot(statement);
	const visibleRanked = rankedIds
		? children.filter((child) => rankedIds.has(child.statementId) && !child.hide).length
		: 0;
	const needsMore = hasMore && (enough === undefined || visibleRanked < enough);

	useEffect(() => {
		if (!needsMore || isLoading || requestedRef.current === loadMore) return;
		requestedRef.current = loadMore;
		loadMore();
	}, [needsMore, isLoading, loadMore]);

	return useMemo(
		() => getBallot(statement, children, neutralOrder),
		[statement, children, neutralOrder],
	);
}
