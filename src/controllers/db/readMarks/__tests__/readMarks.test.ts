import { getDoc, runTransaction } from 'firebase/firestore';
import { MAX_READ_MARKS, type ReadMark, type ReadMarks } from '@freedi/shared-types';
import { recordSeenOnSubscription } from '@/controllers/db/subscriptions/setSubscriptions';
import { logError } from '@/utils/errorHandling';
import { fetchReadMarks, markStatementRead, markStatementSeen } from '../readMarks';

interface Place {
	statementId: string;
	parentId: string;
	topParentId: string;
	descendantMessageCount?: number;
}

const mockDispatch = jest.fn();
const mockStatements: Record<string, Place> = {};

jest.mock('firebase/firestore', () => ({
	getDoc: jest.fn(),
	runTransaction: jest.fn(),
	deleteField: () => 'DELETE',
	FieldPath: class {
		path: string;
		constructor(...parts: string[]) {
			this.path = parts.join('/');
		}
	},
}));
jest.mock('@/controllers/db/config', () => ({ FireStore: {} }));
jest.mock('@/controllers/db/subscriptions/setSubscriptions', () => ({
	recordSeenOnSubscription: jest.fn(),
}));
jest.mock('@/redux/store', () => ({
	store: { dispatch: (action: unknown) => mockDispatch(action), getState: () => ({}) },
}));
jest.mock('@/redux/statements/statementsSlice', () => ({
	setSeenMessageCounts: (marks: unknown) => marks,
	statementSelector: (id: string) => () => mockStatements[id],
}));
jest.mock('@/utils/firebaseUtils', () => ({
	createDocRef: (collection: string, id: string) => `${collection}/${id}`,
	getCurrentTimestamp: () => 1000,
}));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));

const set = jest.fn();
const update = jest.fn();

function stored(seen?: Record<string, ReadMark>): void {
	(runTransaction as jest.Mock).mockImplementation(
		async (_db: unknown, run: (transaction: unknown) => Promise<number>) =>
			run({
				get: async () => ({ exists: () => Boolean(seen), data: () => ({ seen }) as ReadMarks }),
				set,
				update,
			}),
	);
}

beforeEach(() => {
	jest.clearAllMocks();
	mockStatements.space = { statementId: 'space', parentId: 'top', topParentId: 'space' };
	mockStatements.answer = {
		statementId: 'answer',
		parentId: 'q',
		topParentId: 'space',
		descendantMessageCount: 7,
	};
});

describe('markStatementRead', () => {
	it('creates the person’s marks for the space on the first read', async () => {
		stored();
		await expect(markStatementRead('answer', 'me', 4)).resolves.toBe(true);
		expect(set).toHaveBeenCalledWith('readMarks/me--space', {
			userId: 'me',
			topParentId: 'space',
			seen: { answer: { count: 4, at: 1000 } },
			lastUpdate: 1000,
		});
		expect(mockDispatch).toHaveBeenCalledWith([{ statementId: 'answer', seenMessageCount: 4 }]);
	});

	it('changes only its own mark when the document is there', async () => {
		stored({ other: { count: 2, at: 1 } });
		await markStatementRead('answer', 'me', 4);
		expect(set).not.toHaveBeenCalled();
		expect(update).toHaveBeenCalledWith(
			'readMarks/me--space',
			'lastUpdate',
			1000,
			expect.objectContaining({ path: 'seen/answer' }),
			{ count: 4, at: 1000 },
		);
	});

	it('never lowers a mark, and shows the stored one', async () => {
		stored({ answer: { count: 9, at: 1 } });
		await markStatementRead('answer', 'me', 4);
		expect(update).not.toHaveBeenCalled();
		expect(mockDispatch).toHaveBeenCalledWith([{ statementId: 'answer', seenMessageCount: 9 }]);
	});

	it('drops the oldest mark at the cap', async () => {
		stored(
			Object.fromEntries(
				Array.from({ length: MAX_READ_MARKS }, (_, i) => [`s${i}`, { count: 1, at: i }]),
			),
		);
		await markStatementRead('answer', 'me', 4);
		expect(update.mock.calls[0].slice(5)).toEqual([
			expect.objectContaining({ path: 'seen/s0' }),
			'DELETE',
		]);
	});

	it('keeps a space’s own mark on the subscription', async () => {
		(recordSeenOnSubscription as jest.Mock).mockResolvedValue(false);
		await expect(markStatementRead('space', 'me', 4)).resolves.toBe(false);
		expect(recordSeenOnSubscription).toHaveBeenCalledWith('space', 'me', 4);
		expect(runTransaction).not.toHaveBeenCalled();
	});

	it.each([
		['logs a failed write', new Error('offline'), 1],
		['is quiet when the write is refused', { code: 'permission-denied' }, 0],
	])('%s', async (_, error, logs) => {
		(runTransaction as jest.Mock).mockRejectedValue(error);
		await expect(markStatementRead('answer', 'me', 4)).resolves.toBe(true);
		expect(logError).toHaveBeenCalledTimes(logs);
		expect(mockDispatch).not.toHaveBeenCalled();
	});
});

describe('markStatementSeen', () => {
	it('marks with the counter the store holds', async () => {
		stored();
		markStatementSeen('answer', 'me');
		await Promise.resolve();
		expect(runTransaction).toHaveBeenCalledTimes(1);
	});

	it('does nothing before sign-in', () => {
		markStatementSeen('answer', undefined);
		expect(runTransaction).not.toHaveBeenCalled();
	});
});

describe('fetchReadMarks', () => {
	it('reads a space once per session', async () => {
		(getDoc as jest.Mock).mockResolvedValue({
			data: () => ({ seen: { a: { count: 3, at: 1 }, b: { count: 0, at: 1 } } }),
		});
		await fetchReadMarks('me', 'once');
		await fetchReadMarks('me', 'once');
		expect(getDoc).toHaveBeenCalledTimes(1);
		expect(mockDispatch).toHaveBeenCalledWith([
			{ statementId: 'a', seenMessageCount: 3 },
			{ statementId: 'b', seenMessageCount: 0 },
		]);
	});

	it('is quiet when nothing was read there yet', async () => {
		(getDoc as jest.Mock).mockResolvedValue({ data: () => undefined });
		await fetchReadMarks('me', 'new');
		expect(mockDispatch).not.toHaveBeenCalled();
	});

	it('tries again after a failure', async () => {
		(getDoc as jest.Mock).mockRejectedValueOnce(new Error('offline'));
		await fetchReadMarks('me', 'retry');
		(getDoc as jest.Mock).mockResolvedValue({ data: () => undefined });
		await fetchReadMarks('me', 'retry');
		expect(getDoc).toHaveBeenCalledTimes(2);
		expect(logError).toHaveBeenCalledTimes(1);
	});
});
