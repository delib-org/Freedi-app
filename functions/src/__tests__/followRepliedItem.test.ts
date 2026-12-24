import type { Firestore } from 'firebase-admin/firestore';
import { Collections, Role, Statement, StatementType } from '@freedi/shared-types';
import { createFakeDb, FakeDb } from '../progress/__tests__/fakeDb';

jest.mock('firebase-admin/firestore', () => ({ FieldValue: {}, FieldPath: class {} }));
jest.mock('../utils/errorHandling', () => ({ logError: jest.fn() }));

import { followRepliedItem } from '../followRepliedItem';
import { logError } from '../utils/errorHandling';

let fake: FakeDb;
const db = (): Firestore => fake.db as unknown as Firestore;

function statementOf(overrides: Partial<Statement>, uid: string): Statement {
	return {
		statement: 'text',
		statementType: StatementType.option,
		parentId: 'q',
		topParentId: 'space',
		parents: ['space', 'q'],
		creatorId: uid,
		creator: { uid, displayName: uid, email: `${uid}@example.org`, isAnonymous: false },
		createdAt: 7,
		lastUpdate: 7,
		consensus: 0,
		...overrides,
	} as Statement;
}

const answer = statementOf({ statementId: 'answer' }, 'author');
const reply = statementOf(
	{ statementId: 'reply', statementType: StatementType.statement, parentId: 'answer' },
	'replier',
);
const recordOf = (uid: string) => fake.read(Collections.statementsSubscribe, `${uid}--answer`);

beforeEach(() => {
	fake = createFakeDb();
	jest.clearAllMocks();
});

describe('followRepliedItem', () => {
	it('makes the replier a follower: in the app and by push, not by email', async () => {
		await followRepliedItem(db(), reply, answer);
		expect(recordOf('replier')).toMatchObject({
			userId: 'replier',
			statementId: 'answer',
			role: Role.member,
			user: { uid: 'replier', displayName: 'replier' },
			getInAppNotification: true,
			getPushNotification: true,
			getEmailNotification: false,
			createdAt: 7,
		});
	});

	it('stores nobody’s email address, the earlier repliers’ included', async () => {
		const earlier = statementOf({ statementId: 'earlier' }, 'someone');
		await followRepliedItem(db(), reply, { ...answer, lastSubStatements: [earlier] });
		expect(JSON.stringify(recordOf('replier'))).not.toContain('@');
		// Firestore refuses a field set to undefined.
		expect(recordOf('replier')?.statement).not.toHaveProperty('lastSubStatements');
	});

	it('follows the answer, not the message, when replying deeper in its discussion', async () => {
		fake.seed(Collections.statements, 'answer', answer as unknown as Record<string, unknown>);
		const message = statementOf({ ...reply, statementId: 'message' }, 'someone');
		await followRepliedItem(
			db(),
			statementOf({ ...reply, parentId: 'message' }, 'replier'),
			message,
		);
		expect(recordOf('replier')).toMatchObject({ statementId: 'answer' });
		expect(fake.read(Collections.statementsSubscribe, 'replier--message')).toBeUndefined();
	});

	it('leaves a record they already have as it is', async () => {
		const muted = { role: Role.admin, getPushNotification: false };
		fake.seed(Collections.statementsSubscribe, 'replier--answer', muted);
		await followRepliedItem(db(), reply, answer);
		expect(recordOf('replier')).toEqual(muted);
		expect(logError).not.toHaveBeenCalled();
	});

	it.each([
		['the author replies', statementOf({ ...reply, creator: answer.creator }, 'author'), answer],
		['a paragraph is added', { ...reply, statementType: StatementType.paragraph }, answer],
		['a question is answered', reply, { ...answer, statementType: StatementType.question }],
		[
			'a student without a device replies',
			{ ...reply, creator: { uid: 'nd_a', displayName: '' } },
			answer,
		],
	])('writes nothing when %s', async (_, newReply, parent) => {
		await followRepliedItem(db(), newReply as Statement, parent as Statement);
		expect(fake.createCalls).toEqual([]);
	});

	it('logs a failed write and does not throw', async () => {
		const broken = {
			collection: () => ({
				doc: () => ({ create: async () => Promise.reject(new Error('down')) }),
			}),
		} as unknown as Firestore;
		await expect(followRepliedItem(broken, reply, answer)).resolves.toBeUndefined();
		expect(logError).toHaveBeenCalledTimes(1);
	});
});
