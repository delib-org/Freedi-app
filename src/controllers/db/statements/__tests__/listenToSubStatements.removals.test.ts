import { listenToSubStatements } from '../listenToStatements';

const mockDispatch = jest.fn();
const serverDocs = new Set<string>();
let capturedCallback: ((snapshot: unknown) => void) | undefined;

jest.mock('firebase/auth', () => ({}));
jest.mock('firebase/firestore', () => ({
	and: jest.fn(),
	or: jest.fn(),
	query: jest.fn(),
	where: jest.fn(),
	orderBy: jest.fn(),
	limit: jest.fn(),
	startAfter: jest.fn(),
	getDocs: jest.fn(),
	getDoc: jest.fn(async (ref: { id: string }) => ({ exists: () => serverDocs.has(ref.id) })),
}));
jest.mock('../../config', () => ({ FireStore: {} }));
jest.mock('@/redux/store', () => ({
	store: { dispatch: (...args: unknown[]) => mockDispatch(...args) },
}));
jest.mock('@/redux/statements/statementsSlice', () => ({
	setStatement: (s: unknown) => ({ type: 'set', payload: s }),
	setStatements: (s: unknown) => ({ type: 'setMany', payload: s }),
	deleteStatement: (id: string) => ({ type: 'delete', payload: id }),
}));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));
jest.mock('@/utils/firebaseUtils', () => ({
	createStatementRef: (id: string) => ({ id }),
	createCollectionRef: jest.fn(),
	createSubscriptionRef: jest.fn(),
}));
jest.mock('@/controllers/utils/ListenerManager', () => ({
	listenerManager: { hasListener: () => false },
}));
jest.mock('@/controllers/utils/firstLoadThenListen', () => ({ firstLoadThenListen: jest.fn() }));
jest.mock('@/controllers/db/membership/membersPage', () => ({
	membersOfStatementQuery: jest.fn(),
}));
jest.mock('../readScopes', () => ({
	listenInScopes: (_id: string, start: (scopes: string[]) => () => void) => start(['open']),
	childListScopes: jest.fn(),
	scopeChunksOf: jest.fn(),
}));
jest.mock('@/controllers/utils/firestoreListenerHelpers', () => ({
	generateListenerKey: () => 'key',
	createManagedDocumentListener: jest.fn(),
	createManagedCollectionListener: (_q: unknown, _key: string, cb: (s: unknown) => void) => {
		capturedCallback = cb;

		return jest.fn();
	},
}));

interface Change {
	type: 'added' | 'modified' | 'removed';
	id: string;
}

function snapshotOf(changes: Change[]) {
	const docChanges = changes.map(({ type, id }) => ({
		type,
		doc: { data: () => ({ statementId: id, statement: id }) },
	}));

	return { forEach: jest.fn(), size: changes.length, docChanges: () => docChanges };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function deletedIds(): string[] {
	return mockDispatch.mock.calls
		.map(([action]) => action as { type: string; payload: string })
		.filter((action) => action.type === 'delete')
		.map((action) => action.payload);
}

describe('listenToSubStatements with a limit: a removal that comes with an addition', () => {
	beforeEach(() => {
		mockDispatch.mockClear();
		serverDocs.clear();
		capturedCallback = undefined;
		listenToSubStatements('question-1', 'top', 5);
		capturedCallback?.(snapshotOf([])); // first call: initial load
	});

	it('drops the card of a statement deleted on the server (a merge deletes and adds at once)', async () => {
		serverDocs.add('merged');

		capturedCallback?.(
			snapshotOf([
				{ type: 'added', id: 'merged' },
				{ type: 'removed', id: 'original' },
			]),
		);
		await flush();

		expect(deletedIds()).toEqual(['original']);
	});

	it('keeps the card of a statement only pushed out of the window', async () => {
		serverDocs.add('newest');
		serverDocs.add('oldest');

		capturedCallback?.(
			snapshotOf([
				{ type: 'added', id: 'newest' },
				{ type: 'removed', id: 'oldest' },
			]),
		);
		await flush();

		expect(deletedIds()).toEqual([]);
	});

	it('drops a removal with no addition straight away', () => {
		capturedCallback?.(snapshotOf([{ type: 'removed', id: 'gone' }]));

		expect(deletedIds()).toEqual(['gone']);
	});
});
