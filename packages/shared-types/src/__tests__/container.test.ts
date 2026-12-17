import { isContainer } from '../models/statement/container';
import { StatementType } from '../models/TypeEnums';

const CONTAINERS = [StatementType.group, StatementType.question, StatementType.document];

describe('isContainer', () => {
	it.each(Object.values(StatementType))('judges a nested %s by its type', (statementType) => {
		expect(isContainer({ statementType, parentId: 'q1' })).toBe(
			CONTAINERS.includes(statementType),
		);
	});

	it('counts an answer opened as a document', () => {
		expect(
			isContainer({ statementType: StatementType.option, parentId: 'q1', isDocument: true }),
		).toBe(true);
	});

	it('counts anything at the top', () => {
		expect(isContainer({ statementType: StatementType.option, parentId: 'top' })).toBe(true);
	});
});
