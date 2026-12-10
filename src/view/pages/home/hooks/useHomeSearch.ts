import { useMemo } from 'react';
import { useStatementSearch } from '@/controllers/hooks/useStatementSearch';
import { SearchScope } from '@freedi/shared-types';
import { HomeModel, mergeFoundIntoHome } from '../homeModel';

// Spaces and top-level questions: a small set of its own, so matching answers
// can never crowd a space out of the results.
const TOP_LEVEL_SCOPE: SearchScope = { kind: 'home' };
// Every subscription, for the questions inside spaces.
const ALL_SCOPE: SearchScope = { kind: 'subscriptions' };

/** Home's search: the loaded lists at once, then every subscription beyond them. */
export function useHomeSearch(
	model: HomeModel,
	searchText: string,
): HomeModel & { searching: boolean; failed: boolean } {
	const term = searchText.trim();
	const topLevel = useStatementSearch(term ? TOP_LEVEL_SCOPE : null, term);
	const all = useStatementSearch(term ? ALL_SCOPE : null, term);
	const searches = [topLevel, all];
	const isCurrent = searches.every(({ query }) => query === term);
	const merged = useMemo(() => {
		const matches = isCurrent ? [...topLevel.lexical, ...all.lexical] : [];

		return mergeFoundIntoHome(
			model,
			term,
			matches.map(({ candidate }) => candidate),
		);
	}, [model, term, isCurrent, topLevel.lexical, all.lexical]);

	return {
		...merged,
		// Matches home does not list (answers) are in `lexical` too, so "still
		// looking" cannot be read from whether anything matched.
		searching: !isCurrent || searches.some(({ isIncomplete }) => isIncomplete),
		failed: isCurrent && searches.some(({ hasError }) => hasError),
	};
}
