const transactionUpdate = jest.fn();
let storedStatement: Record<string, unknown> | undefined;

jest.mock('firebase/firestore', () => ({
	getDoc: jest.fn(),
	updateDoc: jest.fn(),
	runTransaction: jest.fn(async (_db: unknown, run: (t: unknown) => Promise<unknown>) =>
		run({
			get: async () => ({
				exists: () => storedStatement !== undefined,
				data: () => storedStatement,
			}),
			update: transactionUpdate,
		}),
	),
}));
jest.mock('../../config', () => ({ FireStore: {} }));
const mockDispatch = jest.fn();
jest.mock('@/redux/store', () => ({
	store: { getState: jest.fn(), dispatch: (...args: unknown[]) => mockDispatch(...args) },
}));
jest.mock('@/redux/statements/statementsSlice', () => ({
	deleteStatement: (id: string) => ({ type: 'delete', payload: id }),
}));
jest.mock('@/services/logger', () => ({ logger: { info: jest.fn() } }));
jest.mock('@/utils/firebaseUtils', () => ({
	createStatementRef: jest.fn(() => ({ id: 'ref' })),
	getCurrentTimestamp: jest.fn(() => 1234),
}));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));

import { logError } from '@/utils/errorHandling';

import { toggleStatementHide } from '../statementVisibility';

const MARK = { reason: 'inappropriate-language', hiddenAt: 1, eventId: 'e' };

beforeEach(() => {
	transactionUpdate.mockClear();
	mockDispatch.mockClear();
	(logError as jest.Mock).mockClear();
});

describe('toggleStatementHide and the automatic check', () => {
	it('records the restore when a host unhides a flagged answer', async () => {
		storedStatement = { hide: true, answerModeration: MARK };

		await expect(toggleStatementHide('answer-1')).resolves.toBe(false);

		expect(transactionUpdate).toHaveBeenCalledWith(expect.anything(), {
			hide: false,
			'answerModeration.restoredAt': 1234,
		});
	});

	it('keeps the first restore time on a later unhide', async () => {
		storedStatement = { hide: true, answerModeration: { ...MARK, restoredAt: 5 } };

		await toggleStatementHide('answer-1');

		expect(transactionUpdate).toHaveBeenCalledWith(expect.anything(), { hide: false });
	});

	it('writes only hide for an answer hidden by hand', async () => {
		storedStatement = { hide: true };

		await toggleStatementHide('answer-1');

		expect(transactionUpdate).toHaveBeenCalledWith(expect.anything(), { hide: false });
	});

	it('writes only hide when hiding', async () => {
		storedStatement = { hide: false };

		await expect(toggleStatementHide('answer-1')).resolves.toBe(true);

		expect(transactionUpdate).toHaveBeenCalledWith(expect.anything(), { hide: true });
	});
});

describe('toggleStatementHide on a statement already deleted on the server', () => {
	it('removes its card instead of reporting an error (Sentry FREEDI-APP-3V)', async () => {
		storedStatement = undefined;
		jest.spyOn(console, 'info').mockImplementation(() => undefined);

		await expect(toggleStatementHide('answer-1')).resolves.toBeUndefined();

		expect(transactionUpdate).not.toHaveBeenCalled();
		expect(mockDispatch).toHaveBeenCalledWith({ type: 'delete', payload: 'answer-1' });
		expect(logError).not.toHaveBeenCalled();
	});
});
