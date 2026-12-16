import { useEffect, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import { CutoffBy, ResultsBy, Statement, defaultResultsSettings } from '@freedi/shared-types';
import { BALLOT } from '@/constants/common';
import { listenToBatchAnswers } from '@/controllers/db/statements/answerBatch';
import { listenToMindMapClusters } from '@/controllers/db/statements/optimizedListeners';
import { getBallot, getBallotScope, standaloneAnswers } from '@/helpers/ballot';
import type { AnswerViewsState } from '@/redux/answerViews/answerViewsSlice';
import { statementSubsSelector } from '@/redux/statements/statementsSlice';
import { canParticipantsAddAnswers } from '../components/questionScreen/questionScreenLogic';
import { useRankedAnswers } from './useRankedAnswers';

const selectSideLoadedIds = (state: { answerViews: AnswerViewsState }) =>
	state.answerViews.sideLoadedIds;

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

export interface BallotView {
	/** The answers to vote on, in reading order. */
	ballot: Statement[];
	/** Everything loaded under the question, hidden answers and originals included. */
	children: Statement[];
}

/**
 * The answers on this question's ballot. The question page keeps only its
 * newest children in the store, so this pages in the rest and follows the
 * combined answers: everyone must vote on the same ballot, however long the
 * question has been running and whatever the host hides or combines meanwhile.
 */
export function useBallot(statement: Statement | undefined, neutralOrder: boolean): BallotView {
	const statementId = statement?.statementId;
	const childrenSelector = useMemo(() => statementSubsSelector(statementId), [statementId]);
	const children = useSelector(childrenSelector);
	const { rankedIds, hasMore, isLoading, loadMore } = useRankedAnswers(statementId, !!statement);
	// `loadMore` changes with the page cursor, so a failed page is not retried in a loop.
	const requestedRef = useRef<(() => void) | undefined>(undefined);

	useEffect(() => {
		if (!statementId) return;

		return listenToMindMapClusters(statementId);
	}, [statementId]);

	const enough = statement && answersThatSettleBallot(statement);
	const rankedStandalone = rankedIds
		? standaloneAnswers(children).filter(
				(answer) => rankedIds.has(answer.statementId) && !answer.hide,
			).length
		: 0;
	const needsMore = hasMore && (enough === undefined || rankedStandalone < enough);

	useEffect(() => {
		if (!needsMore || isLoading || requestedRef.current === loadMore) return;
		requestedRef.current = loadMore;
		loadMore();
	}, [needsMore, isLoading, loadMore]);

	// Paged answers have no listener of their own, so a hide would not reach people mid-vote.
	const sideLoaded = useSelector(selectSideLoadedIds);
	const pagedKey = children
		.filter((child) => sideLoaded[child.statementId] && !child.isCluster)
		.map((child) => child.statementId)
		.join(',');
	const isSettled = !needsMore && !isLoading;

	useEffect(() => {
		if (!statementId || !isSettled || !pagedKey) return;

		return listenToBatchAnswers(statementId, pagedKey.split(',').slice(0, BALLOT.MAX_LIVE_PAGED));
	}, [statementId, isSettled, pagedKey]);

	const ballot = useMemo(
		() => getBallot(statement, children, neutralOrder),
		[statement, children, neutralOrder],
	);

	return { ballot, children };
}
