import { describe, it, expect, beforeEach } from '@jest/globals';
import { Collections, Role, StatementType } from '@freedi/shared-types';
import { FakeFirestore } from '../userFeed/__tests__/fakeFirestore';

let mockDb = new FakeFirestore();

jest.mock('../db', () => ({
	get db() {
		return mockDb;
	},
}));
jest.mock('../index', () => ({
	get db() {
		return mockDb;
	},
}));
jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('../utils/errorHandling', () => ({ logError: jest.fn() }));
jest.mock('../fn_adminStats', () => ({
	onSubscriptionCreatedStats: jest.fn(() => Promise.resolve()),
	onStatementDeletedStats: jest.fn(() => Promise.resolve()),
}));

import { logError } from '../utils/errorHandling';
import {
	updateMemberCount,
	onSubscriptionCreated,
	onSubscriptionDeleted,
	onSubscriptionUpdated,
} from '../fn_subscriptionLifecycle';

const DISCUSSION = 'group-1';
const T0 = 1_800_000_000_000;

type SubscriptionDoc = Record<string, unknown>;

function subscriptionDoc(
	userId: string,
	role: Role,
	overrides: SubscriptionDoc = {},
): SubscriptionDoc {
	const creator = { uid: 'owner', displayName: 'Owner' };

	return {
		statementsSubscribeId: `${userId}--${DISCUSSION}`,
		userId,
		statementId: DISCUSSION,
		role,
		parentId: 'top',
		statementType: StatementType.group,
		lastUpdate: T0,
		createdAt: T0,
		user: { uid: userId, displayName: userId },
		statement: {
			statementId: DISCUSSION,
			statement: 'A group',
			statementType: StatementType.group,
			creatorId: creator.uid,
			creator,
			parentId: 'top',
			consensus: 0,
		},
		...overrides,
	};
}

const snapshotEvent = (id: string, data: SubscriptionDoc) =>
	({ params: { subscriptionId: id }, data: { id, data: () => data } }) as never;

const changeEvent = (id: string, before: SubscriptionDoc, after: SubscriptionDoc) =>
	({
		params: { subscriptionId: id },
		data: {
			before: { id, exists: true, data: () => before },
			after: { id, exists: true, data: () => after },
		},
	}) as never;

async function joinAs(
	userId: string,
	role: Role,
	overrides: SubscriptionDoc = {},
): Promise<string> {
	const id = `${userId}--${DISCUSSION}`;
	const doc = subscriptionDoc(userId, role, overrides);
	mockDb.seed(Collections.statementsSubscribe, id, doc);
	await onSubscriptionCreated(snapshotEvent(id, doc));

	return id;
}

async function leave(subscriptionId: string): Promise<void> {
	const doc = mockDb.read(Collections.statementsSubscribe, subscriptionId) as SubscriptionDoc;
	mockDb.rowsOf(Collections.statementsSubscribe).delete(subscriptionId);
	await onSubscriptionDeleted(snapshotEvent(subscriptionId, doc));
}

async function changeRole(subscriptionId: string, role: Role): Promise<void> {
	const before = mockDb.read(Collections.statementsSubscribe, subscriptionId) as SubscriptionDoc;
	const after = { ...before, role };
	mockDb.seed(Collections.statementsSubscribe, subscriptionId, after);
	await onSubscriptionUpdated(changeEvent(subscriptionId, before, after));
}

const memberCount = (): unknown => mockDb.read(Collections.statements, DISCUSSION)?.numberOfMembers;
const feedOf = (userId: string) => mockDb.read(Collections.userFeed, `${userId}--${DISCUSSION}`);

describe('subscription lifecycle (member count + userFeed)', () => {
	beforeEach(() => {
		mockDb = new FakeFirestore();
		mockDb.seed(Collections.statements, DISCUSSION, {
			statementId: DISCUSSION,
			parentId: 'top',
			topParentId: DISCUSSION,
			statementType: StatementType.group,
		});
	});

	it('counts members on join and creates their feed entry', async () => {
		await joinAs('owner', Role.admin);
		await joinAs('alice', Role.member);
		await joinAs('bob', Role.member);

		expect(memberCount()).toBe(3);
		expect(feedOf('alice')).toMatchObject({
			userId: 'alice',
			statementId: DISCUSSION,
			subscriptionId: `alice--${DISCUSSION}`,
			lastActivity: T0,
		});
	});

	it('recounts on leave and deletes the feed entry', async () => {
		await joinAs('owner', Role.admin);
		const alice = await joinAs('alice', Role.member);
		await leave(alice);

		expect(memberCount()).toBe(1);
		expect(feedOf('alice')).toBeUndefined();
	});

	it('keeps the count on a role change (every role counts, as before) and drops a banned member from the feed', async () => {
		await joinAs('owner', Role.admin);
		const alice = await joinAs('alice', Role.member);
		await changeRole(alice, Role.banned);

		expect(memberCount()).toBe(2);
		expect(feedOf('alice')).toBeUndefined();
	});

	it('removes the token an old client sent when it joined, without registering anything', async () => {
		const id = `dana--${DISCUSSION}`;
		const doc = subscriptionDoc('dana', Role.member, {
			getPushNotification: true,
			tokens: ['device-1'],
		});
		mockDb.seed(Collections.pushNotifications, 'device-1', { token: 'device-1', userId: 'dana' });
		mockDb.seed(Collections.statementsSubscribe, id, doc);

		await onSubscriptionCreated(snapshotEvent(id, doc));

		expect(mockDb.read(Collections.statementsSubscribe, id)?.tokens).not.toEqual(['device-1']);
		expect(memberCount()).toBe(1);
	});

	it('does nothing when only the old tokens field changed (the strip and the cleanup)', async () => {
		const alice = await joinAs('alice', Role.member, { tokens: ['device-1'] });
		const before = mockDb.read(Collections.statementsSubscribe, alice) as SubscriptionDoc;
		const { tokens: _removed, ...after } = before;
		const feedBefore = feedOf('alice');
		mockDb.seed(Collections.statementsSubscribe, alice, after);
		mockDb.resetCounters();

		await onSubscriptionUpdated(changeEvent(alice, before, after));

		expect(_removed).toBeDefined();
		expect(mockDb.writes).toBe(0);
		expect(mockDb.reads).toBe(0);
		expect(feedOf('alice')).toEqual(feedBefore);
	});

	it('gives a waiting member a feed entry (it leads to the waiting-for-approval screen)', async () => {
		await joinAs('carol', Role.waiting);

		expect(feedOf('carol')).toMatchObject({ userId: 'carol', statementId: DISCUSSION });
	});

	it('keeps the same entry, unbumped, when a waiting member is approved (waiting → member → admin)', async () => {
		const carol = await joinAs('carol', Role.waiting);
		mockDb.seed(Collections.userFeed, carol, { ...feedOf('carol'), lastActivity: 42 });

		await changeRole(carol, Role.member);
		expect(feedOf('carol')?.lastActivity).toBe(42);

		await changeRole(carol, Role.admin);
		expect(feedOf('carol')?.lastActivity).toBe(42);
	});

	it('deletes the entry on member → banned and recreates it on banned → member', async () => {
		const alice = await joinAs('alice', Role.member);
		await changeRole(alice, Role.banned);
		expect(feedOf('alice')).toBeUndefined();

		await changeRole(alice, Role.member);
		expect(feedOf('alice')).toMatchObject({ userId: 'alice', subscriptionId: alice });
	});

	it('deletes the entry when a member unsubscribes by role', async () => {
		const alice = await joinAs('alice', Role.member);
		await changeRole(alice, Role.unsubscribed);

		expect(feedOf('alice')).toBeUndefined();
	});

	it('reverts a ban of an admin and leaves their feed entry in place', async () => {
		const owner = await joinAs('owner', Role.admin);
		await changeRole(owner, Role.banned);

		expect(mockDb.read(Collections.statementsSubscribe, owner)?.role).toBe(Role.admin);
		expect(feedOf('owner')).toBeDefined();
	});

	it('does not count Sign-document subscriptions and gives sub-statement subscriptions no feed entry', async () => {
		await joinAs('owner', Role.admin);
		await joinAs('dora', Role.member, { statementType: StatementType.document });
		await joinAs('eve', Role.member, {
			parentId: 'some-parent',
			statement: { parentId: 'some-parent' },
		});

		expect(memberCount()).toBe(2);
		expect(feedOf('eve')).toBeUndefined();
	});

	it('does not touch the feed or the count for an update that is not a role change (e.g. read state)', async () => {
		const alice = await joinAs('alice', Role.member);
		mockDb.resetCounters();
		const before = mockDb.read(Collections.statementsSubscribe, alice) as SubscriptionDoc;
		await onSubscriptionUpdated(
			changeEvent(alice, before, { ...before, lastReadTimestamp: T0 + 1 }),
		);

		expect(mockDb.reads).toBe(0);
		expect(mockDb.writes).toBe(0);
	});

	it('converges when the delete trigger of a quick leave runs after the re-join', async () => {
		const alice = await joinAs('alice', Role.member);
		const oldDoc = mockDb.read(Collections.statementsSubscribe, alice) as SubscriptionDoc;
		// re-joined already: the subscription exists again when the late delete trigger runs
		await onSubscriptionDeleted(snapshotEvent(alice, oldDoc));

		expect(feedOf('alice')).toBeDefined();
	});

	it('skips quietly when the statement is already deleted (cascade), without writing the statement or throwing', async () => {
		const alice = await joinAs('alice', Role.member);
		mockDb.rowsOf(Collections.statements).delete(DISCUSSION);
		mockDb.rowsOf(Collections.questionProgress).delete(DISCUSSION);
		mockDb.resetCounters();

		await expect(updateMemberCount(mockDb as never, DISCUSSION)).resolves.toBeUndefined();
		await leave(alice);

		expect(mockDb.read(Collections.statements, DISCUSSION)).toBeUndefined();
		expect(mockDb.read(Collections.questionProgress, DISCUSSION)).toBeUndefined();
		expect(logError).not.toHaveBeenCalled();
	});

	it('keeps no member count on an answer, so a follow writes nothing to it', async () => {
		const answer = {
			statementId: DISCUSSION,
			parentId: 'question-1',
			topParentId: 'space',
			statementType: StatementType.option,
		};
		mockDb.seed(Collections.statements, DISCUSSION, answer);
		await updateMemberCount(mockDb as never, DISCUSSION);
		expect(mockDb.read(Collections.statements, DISCUSSION)).toEqual(answer);
	});

	it('still reports a real failure while counting', async () => {
		const failure = new Error('firestore unavailable');
		const spy = jest.spyOn(mockDb, 'collection').mockImplementation(() => {
			throw failure;
		});

		await expect(updateMemberCount(mockDb as never, DISCUSSION)).rejects.toThrow(failure);
		spy.mockRestore();
	});

	describe('keeping the question document quiet', () => {
		const progress = (id = DISCUSSION) => mockDb.read(Collections.questionProgress, id);
		const statementLastUpdate = (): unknown =>
			mockDb.read(Collections.statements, DISCUSSION)?.lastUpdate;
		const joinMany = async (from: number, to: number): Promise<void> => {
			for (let i = from; i <= to; i += 1) await joinAs(`user${i}`, Role.member);
		};

		it('stores the exact count on the progress doc for every join', async () => {
			await joinMany(1, 3);

			expect(progress()?.members).toBe(3);
		});

		it('leaves the question alone between milestones', async () => {
			await joinMany(1, 20);
			expect(memberCount()).toBe(20);
			const stamped = statementLastUpdate();

			await joinMany(21, 24);

			expect(memberCount()).toBe(20);
			expect(statementLastUpdate()).toBe(stamped);
			expect(progress()?.members).toBe(24);
		});

		it('copies the exact number when a milestone is reached', async () => {
			await joinMany(1, 25);

			expect(memberCount()).toBe(25);
			expect(progress()?.members).toBe(25);
		});

		it('recounts a leave on the progress doc too', async () => {
			await joinMany(1, 21);
			await leave(`user21--${DISCUSSION}`);

			expect(progress()?.members).toBe(20);
			expect(memberCount()).toBe(20);
		});

		it('gives a nested group no progress doc, or Studio would list it as an activity', async () => {
			mockDb.seed(Collections.statements, DISCUSSION, {
				statementId: DISCUSSION,
				parentId: 'parent-group',
				topParentId: 'parent-group',
				statementType: StatementType.group,
			});
			await joinMany(1, 21);

			expect(memberCount()).toBe(21);
			expect(progress()).toBeUndefined();
		});

		it('still copies when a burst of joins jumps past the exact milestone', async () => {
			await joinMany(1, 20);
			for (let i = 21; i <= 25; i += 1) {
				const id = `seeded${i}--${DISCUSSION}`;
				mockDb.seed(
					Collections.statementsSubscribe,
					id,
					subscriptionDoc(`seeded${i}`, Role.member),
				);
			}

			await joinAs('twenty-sixth', Role.member);

			expect(memberCount()).toBe(26);
		});

		it('does not count a join as activity on an existing progress doc', async () => {
			mockDb.seed(Collections.questionProgress, DISCUSSION, {
				statementId: DISCUSSION,
				topParentId: DISCUSSION,
				entered: 3,
				lastActivity: 5,
				lastUpdate: 5,
			});

			await joinAs('alice', Role.member);

			expect(progress()).toMatchObject({ members: 1, lastActivity: 5, entered: 3 });
			expect(progress()?.lastUpdate).toBeGreaterThan(5);
		});
	});

	describe('a waiting person is let in', () => {
		const off = { getInAppNotification: false, getPushNotification: false };
		const subscription = (userId: string) =>
			mockDb.read(Collections.statementsSubscribe, `${userId}--${DISCUSSION}`);

		async function moveFromWaiting(userId: string, role: Role): Promise<void> {
			const id = `${userId}--${DISCUSSION}`;
			const before = subscriptionDoc(userId, Role.waiting, off);
			const after = subscriptionDoc(userId, role, off);
			mockDb.seed(Collections.statementsSubscribe, id, after);
			await onSubscriptionUpdated(changeEvent(id, before, after));
		}

		it('turns in-app on, and push for someone with a device', async () => {
			mockDb.seed(Collections.pushNotifications, 'token-1', { token: 'token-1', userId: 'alice' });

			await moveFromWaiting('alice', Role.member);

			expect(subscription('alice')).toMatchObject({
				getInAppNotification: true,
				getPushNotification: true,
			});
		});

		it('leaves push off for someone with no device', async () => {
			await moveFromWaiting('bob', Role.member);

			expect(subscription('bob')).toMatchObject({
				getInAppNotification: true,
				getPushNotification: false,
			});
		});

		it('does not count a device of another app', async () => {
			mockDb.seed(Collections.pushNotifications, 'token-2', {
				token: 'token-2',
				userId: 'carol',
				app: 'join-class',
			});

			await moveFromWaiting('carol', Role.member);

			expect(subscription('carol')).toMatchObject({ getPushNotification: false });
		});

		it.each([Role.unsubscribed, Role.banned])('changes nothing when moved to %s', async (role) => {
			await moveFromWaiting('dan', role);

			expect(subscription('dan')).toMatchObject(off);
		});

		it('changes nothing for a member whose role did not move', async () => {
			const id = `erin--${DISCUSSION}`;
			const doc = subscriptionDoc('erin', Role.member, off);
			mockDb.seed(Collections.statementsSubscribe, id, doc);

			await onSubscriptionUpdated(changeEvent(id, doc, doc));

			expect(subscription('erin')).toMatchObject(off);
		});
	});

	describe('a Class lesson counts its students (Trello sN881XCU)', () => {
		// The fake's update() is a shallow merge, so the dotted path is a literal key here.
		const studentCount = (): unknown =>
			mockDb.read(Collections.statements, DISCUSSION)?.['statementSettings.studentCount'];
		const lessonUpdates = (): number => mockDb.writesTo(Collections.statements, 'update');

		beforeEach(() => {
			mockDb.seed(Collections.statements, DISCUSSION, {
				statementId: DISCUSSION,
				parentId: 'top',
				topParentId: DISCUSSION,
				statementType: StatementType.question,
				statementSettings: { lessonPlan: { steps: ['waiting'], stepIndex: 0 } },
			});
		});

		it('counts on the lesson itself, even when the copy carried no lesson plan', async () => {
			await joinAs('owner', Role.admin);
			await joinAs('alice', Role.member);
			await joinAs('bob', Role.banned);

			expect(studentCount()).toBe(2);
		});

		it('counts a subscription with no role as a student, as the old phone count did', async () => {
			const id = `old--${DISCUSSION}`;
			const { role, ...doc } = subscriptionDoc('old', Role.member);
			expect(role).toBe(Role.member);
			mockDb.seed(Collections.statementsSubscribe, id, doc);
			await onSubscriptionCreated(snapshotEvent(id, doc));

			expect(studentCount()).toBe(1);
		});

		it('writes the lesson once per join: the member count and the student count together', async () => {
			mockDb.resetCounters();
			await joinAs('owner', Role.admin);
			await joinAs('alice', Role.member);
			await joinAs('bob', Role.member);

			expect(lessonUpdates()).toBe(3);
			expect(memberCount()).toBe(3);
			expect(studentCount()).toBe(2);
		});

		it('recounts on a leave', async () => {
			await joinAs('alice', Role.member);
			const bob = await joinAs('bob', Role.member);
			await leave(bob);

			expect(studentCount()).toBe(1);
		});

		it('recounts when a role crosses the teacher line, not on other updates', async () => {
			const bob = await joinAs('bob', Role.member);
			expect(studentCount()).toBe(1);

			const before = mockDb.read(Collections.statementsSubscribe, bob) as SubscriptionDoc;
			mockDb.resetCounters();
			await onSubscriptionUpdated(changeEvent(bob, before, { ...before, lastUpdate: T0 + 1 }));
			expect(mockDb.reads).toBe(0);

			await changeRole(bob, Role.admin);
			expect(studentCount()).toBe(0);
		});

		it("adds nothing to another app's statement", async () => {
			mockDb.seed(Collections.statements, DISCUSSION, {
				statementId: DISCUSSION,
				parentId: 'top',
				topParentId: DISCUSSION,
				statementType: StatementType.group,
			});
			await joinAs('carol', Role.member);

			expect(studentCount()).toBeUndefined();
			expect(memberCount()).toBe(1);
		});
	});
});
