import { useMemo } from 'react';
import { useStatementSearch } from '@/controllers/hooks/useStatementSearch';
import { SearchScope } from '@freedi/shared-types';
import { HomeModel, mergeFoundIntoHome } from '../homeModel';

// Every subscription, not only top-level ones: home also lists questions inside spaces.
const HOME_SEARCH_SCOPE: SearchScope = { kind: 'subscriptions' };

/** Home's search: the loaded lists at once, then every subscription beyond them. */
export function useHomeSearch(
	model: HomeModel,
	searchText: string,
): HomeModel & { searching: boolean; failed: boolean } {
	const term = searchText.trim();
	const { query, lexical, isLoading, hasError } = useStatementSearch(
		term ? HOME_SEARCH_SCOPE : null,
		term,
	);
	const isCurrent = query === term;
	const merged = useMemo(
		() =>
			mergeFoundIntoHome(model, term, isCurrent ? lexical.map(({ candidate }) => candidate) : []),
		[model, term, isCurrent, lexical],
	);

	return { ...merged, searching: !isCurrent || isLoading, failed: isCurrent && hasError };
}
