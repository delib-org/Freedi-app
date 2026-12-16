import { updateDoc } from 'firebase/firestore';
import { EvaluationUI, Statement } from '@freedi/shared-types';
import { logError } from '@/utils/errorHandling';
import { setBallotScopeToDB } from '../setBallotScope';

jest.mock('firebase/firestore', () => ({ updateDoc: jest.fn() }));
jest.mock('@/utils/firebaseUtils', () => ({
	createStatementRef: jest.fn(() => 'ref'),
	getCurrentTimestamp: () => 42,
	updateTimestamp: () => ({ lastUpdate: 42 }),
}));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));

const updateDocMock = updateDoc as jest.Mock;

function voting(votingStartedAt?: number): Statement {
	return {
		statementId: 'q1',
		evaluationSettings: { evaluationUI: EvaluationUI.voting },
		questionSettings: { votingStartedAt },
	} as Statement;
}

describe('setBallotScopeToDB', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		updateDocMock.mockResolvedValue(undefined);
	});

	it.each([
		['all', false, 'all'],
		['top', true, 'all'],
		['positivelyEvaluated', false, 'positivelyEvaluated'],
	] as const)('%s writes both fields together', async (scope, onlyTop, source) => {
		await setBallotScopeToDB(voting(7), scope);
		expect(updateDocMock).toHaveBeenCalledWith('ref', {
			'statementSettings.inVotingGetOnlyResults': onlyTop,
			'statementSettings.votingOptionsSource': source,
			lastUpdate: 42,
		});
	});

	it('stamps a vote that opened before the start time was kept', async () => {
		await setBallotScopeToDB(voting(), 'top');
		expect(updateDocMock).toHaveBeenCalledWith(
			'ref',
			expect.objectContaining({ 'questionSettings.votingStartedAt': 42 }),
		);
	});

	it('logs and rethrows, so the caller can say it failed', async () => {
		updateDocMock.mockRejectedValue(new Error('denied'));
		await expect(setBallotScopeToDB(voting(7), 'top')).rejects.toThrow('denied');
		expect(logError).toHaveBeenCalled();
	});
});
