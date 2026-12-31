import { SourceApp, Statement, StatementType } from '@freedi/shared-types';

const mockSet = jest.fn();
jest.mock('../index', () => ({
	db: {
		batch: () => ({ set: mockSet, commit: async () => undefined }),
		collection: () => ({ doc: (id: string) => ({ id }) }),
	},
}));
jest.mock('../adminStats/adminStatShards', () => ({}));

import { onStatementCreatedStats } from '../fn_adminStats';

describe('statement counters', () => {
	it('writes the breakdowns as nested objects: a merge takes a dotted key literally', async () => {
		await onStatementCreatedStats({
			statementType: StatementType.option,
			sourceApp: SourceApp.SIGN,
			parentId: 'top',
			createdAt: 1,
		} as Statement);

		expect(mockSet).toHaveBeenCalledTimes(3);
		const written = mockSet.mock.calls[0][1];
		expect(Object.keys(written.byApp)).toEqual(['sign']);
		expect(Object.keys(written.byType)).toEqual(['option']);
		expect(Object.keys(written).some((key) => key.includes('.'))).toBe(false);
	});
});
