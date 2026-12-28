import { SourceApp, StatementType } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';

const mockBatch = { set: jest.fn(), update: jest.fn(), commit: jest.fn().mockResolvedValue(undefined) };

jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

jest.mock('../index', () => ({
	db: {
		batch: () => mockBatch,
		collection: () => ({ doc: (id: string) => ({ id }) }),
	},
}));

import { splitStatementIntoParagraphs } from '../fn_splitStatementIntoParagraphs';

const threeLines = (sourceApp?: SourceApp) =>
	({
		statementId: 's1',
		statement: 'one\ntwo\nthree',
		statementType: StatementType.statement,
		parentId: 'g1',
		topParentId: 'g1',
		parents: ['g1'],
		creatorId: 'u1',
		sourceApp,
	}) as Statement;

describe('splitStatementIntoParagraphs', () => {
	beforeEach(() => jest.clearAllMocks());

	it.each([SourceApp.CHAT, SourceApp.AGORA])('leaves every line of a %s statement in place', async (app) => {
		await splitStatementIntoParagraphs(threeLines(app));
		expect(mockBatch.update).not.toHaveBeenCalled();
		expect(mockBatch.set).not.toHaveBeenCalled();
	});

	it('still splits a statement of the main app', async () => {
		await splitStatementIntoParagraphs(threeLines());
		expect(mockBatch.set).toHaveBeenCalledTimes(2);
		expect(mockBatch.update).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ statement: 'one' }),
		);
	});
});
