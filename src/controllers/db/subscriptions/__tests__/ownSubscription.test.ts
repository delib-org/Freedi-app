import { Statement } from '@freedi/shared-types';

const onSnapshotMock = jest.fn();
const updateDocMock = jest.fn();
const create = jest.fn();

jest.mock('firebase/firestore', () => ({
	getDoc: jest.fn(),
	updateDoc: (...a: unknown[]) => updateDocMock(...a),
	onSnapshot: (...a: unknown[]) => onSnapshotMock(...a),
}));
jest.mock('@/utils/firebaseUtils', () => ({
	createSubscriptionRef: (id: string) => ({ id }),
	getCurrentTimestamp: () => 1000,
}));
jest.mock('@/controllers/general/helpers', () => ({
	getStatementSubscriptionId: (statementId: string, uid: string) => `${uid}--${statementId}`,
}));
jest.mock('@/controllers/utils/subscribeWhenAuthenticated', () => ({
	subscribeWhenAuthenticated: (start: () => unknown) => start(),
}));
jest.mock('@/utils/firestorePersistenceFallback', () => ({ guardUnsubscribe: (u: unknown) => u }));
jest.mock('@/services/notificationService', () => ({ notificationService: {} }));
jest.mock('@/utils/errorHandling', () => ({ logError: jest.fn() }));
jest.mock('../setSubscriptions', () => ({
	setStatementSubscriptionToDB: (...a: unknown[]) => create(...a),
	updateNotificationPreferences: jest.fn(),
}));

import { listenToOwnSubscription, saveOnOwnSubscription } from '../ownSubscription';

describe('ownSubscription', () => {
	beforeEach(() => jest.clearAllMocks());

	it('hears a record that is created after it started listening', () => {
		const onChange = jest.fn();
		listenToOwnSubscription('a1', 'u1', onChange);
		const [ref, onNext] = onSnapshotMock.mock.calls[0];
		expect(ref).toEqual({ id: 'u1--a1' });
		onNext({ exists: () => false });
		onNext({ exists: () => true, data: () => ({ statementId: 'a1' }) });
		expect(onChange.mock.calls).toEqual([[null], [{ statementId: 'a1' }]]);
	});

	it('creates the record without emails, then writes the fields', async () => {
		const answer = { statementId: 'a1', lastSubStatements: [{}] } as unknown as Statement;
		await saveOnOwnSubscription(
			answer,
			{ uid: 'u1', displayName: 'U', email: 'u@example.com' },
			{ notifyOnReplies: false },
		);
		const created = create.mock.calls[0][0];
		expect(created.creator).toEqual({ uid: 'u1', displayName: 'U' });
		expect(created.statement).toEqual({ statementId: 'a1' });
		expect(updateDocMock).toHaveBeenCalledWith(
			{ id: 'u1--a1' },
			{ notifyOnReplies: false, statementId: 'a1', lastUpdate: 1000 },
		);
	});
});
