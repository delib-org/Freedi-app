import { renderHook } from '@testing-library/react';
import { SearchScope, StatementType } from '@freedi/shared-types';
import { HomeModel } from '../../homeModel';
import { useHomeSearch } from '../useHomeSearch';

const mockSearch = jest.fn();
jest.mock('@/controllers/hooks/useStatementSearch', () => ({
	useStatementSearch: (scope: SearchScope | null, query: string) => mockSearch(scope, query),
}));

const empty: HomeModel = { spaces: [], questions: [] };
const match = (statementId: string, statementType: StatementType, parentId: string) => ({
	candidate: {
		statementId,
		title: statementId,
		statementType,
		parentId,
		topParentId: 'top',
		lastUpdate: 1,
	},
	score: 1,
	kind: 'lexical',
});
const state = (extra: object) => ({
	query: 'vit',
	lexical: [],
	isIncomplete: false,
	hasError: false,
	...extra,
});

function search(home: object, subscriptions: object) {
	mockSearch.mockImplementation((scope: SearchScope) =>
		state(scope.kind === 'home' ? home : subscriptions),
	);

	return renderHook(() => useHomeSearch(empty, ' vit ')).result.current;
}

describe('useHomeSearch', () => {
	it('keeps searching while only answers have matched so far', () => {
		const result = search(
			{},
			{ lexical: [match('a', StatementType.option, 'q')], isIncomplete: true },
		);

		expect(result.searching).toBe(true);
		expect(result.questions).toEqual([]);
	});

	it('joins top-level spaces with questions inside spaces', () => {
		const result = search(
			{ lexical: [match('s', StatementType.group, 'top')] },
			{ lexical: [match('q', StatementType.question, 's')] },
		);

		expect(result.spaces.map(({ id }) => id)).toEqual(['s']);
		expect(result.questions.map(({ id }) => id)).toEqual(['q']);
		expect(result.searching).toBe(false);
	});

	it('reports a failure of either search', () => {
		expect(search({}, { hasError: true }).failed).toBe(true);
	});

	it('ignores results of an earlier query', () => {
		const result = search({ query: 'v', lexical: [match('s', StatementType.group, 'top')] }, {});

		expect(result.spaces).toEqual([]);
		expect(result.searching).toBe(true);
	});
});
