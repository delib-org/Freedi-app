import { SearchCandidate, StatementType } from '@freedi/shared-types';
import { HomeModel, mergeFoundIntoHome } from '../homeModel';

function candidate(extra: Partial<SearchCandidate> & { statementId: string }): SearchCandidate {
	return {
		title: extra.statementId,
		statementType: StatementType.group,
		parentId: 'top',
		topParentId: 'top',
		lastUpdate: 1,
		...extra,
	};
}

const loaded: HomeModel = {
	spaces: [
		{ id: 's1', title: 'ויתקין', tone: 'lilac', questionCount: 2, openCount: 1, hosting: true },
	],
	questions: [],
};

describe('mergeFoundIntoHome', () => {
	it('adds a space that home has not loaded, without inventing its counts', () => {
		const { spaces } = mergeFoundIntoHome(loaded, 'ויתקין', [
			candidate({ statementId: 's1', title: 'ויתקין' }),
			candidate({ statementId: 's2', title: 'כפר ויתקין' }),
		]);

		expect(spaces.map(({ id }) => id)).toEqual(['s1', 's2']);
		expect(spaces[0].questionCount).toBe(2);
		expect(spaces[1].questionCount).toBeUndefined();
	});

	it('adds questions at any depth and leaves out answers and inner groups', () => {
		const { spaces, questions } = mergeFoundIntoHome(loaded, 'x', [
			candidate({ statementId: 'q', statementType: StatementType.question, parentId: 's2' }),
			candidate({ statementId: 'o', statementType: StatementType.option, parentId: 'q' }),
			candidate({ statementId: 'g', parentId: 's2' }),
		]);

		expect(questions.map(({ id }) => id)).toEqual(['q']);
		expect(spaces).toEqual([]);
	});

	it('reuses the loaded card for a fuzzy match', () => {
		const { spaces } = mergeFoundIntoHome(loaded, 'ויטקין', [
			candidate({ statementId: 's1', title: 'ויתקין' }),
		]);

		expect(spaces).toEqual(loaded.spaces);
	});
});
