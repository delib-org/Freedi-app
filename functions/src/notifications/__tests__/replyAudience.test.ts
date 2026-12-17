import type { Firestore } from 'firebase-admin/firestore';
import {
	Collections,
	NotificationFrequency,
	Role,
	Statement,
	StatementSubscription,
	StatementType,
} from '@freedi/shared-types';
import { createFakeDb, FakeDb } from '../../progress/__tests__/fakeDb';

jest.mock('firebase-admin/firestore', () => ({ FieldValue: {}, FieldPath: class {} }));
jest.mock('firebase-functions/v1', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

import { findDiscussion, resolveReplyAudience } from '../replyAudience';
import { loadSubscribers } from '../subscriberDelivery';

let fake: FakeDb;
const db = (): Firestore => fake.db as unknown as Firestore;

function stmt(id: string, type: StatementType, parents: string[], author: string): Statement {
	const statement = {
		statementId: id,
		statementType: type,
		statement: id,
		parentId: parents[parents.length - 1] ?? 'top',
		parents,
		topParentId: parents[0] ?? id,
		creator: { uid: author, displayName: author },
	} as unknown as Statement;
	fake.seed(Collections.statements, id, statement as unknown as Record<string, unknown>);

	return statement;
}

function record(
	uid: string,
	statementId: string,
	fields: Partial<StatementSubscription> = {},
): void {
	fake.seed(Collections.statementsSubscribe, `${uid}--${statementId}`, {
		userId: uid,
		user: { uid, displayName: uid },
		statementId,
		role: Role.member,
		getInAppNotification: true,
		...fields,
	});
}

const QUIET = { notificationFrequency: NotificationFrequency.NONE };
const EVERYTHING = { notifyOnAllReplies: true };

let answer: Statement;
let message: Statement;
let reply: Statement;
let nestedReply: Statement;

beforeEach(() => {
	fake = createFakeDb();
	stmt('space', StatementType.group, [], 'owner');
	stmt('q', StatementType.question, ['space'], 'host');
	answer = stmt('a', StatementType.option, ['space', 'q'], 'author');
	message = stmt('m', StatementType.statement, ['space', 'q', 'a'], 'replier');
	reply = stmt('r', StatementType.statement, ['space', 'q', 'a'], 'writer');
	nestedReply = stmt('n', StatementType.statement, ['space', 'q', 'a', 'm'], 'writer');
	record('author', 'a', { role: Role.admin });
});

async function heardBy(newReply: Statement, parent: Statement): Promise<string[]> {
	const followers = await loadSubscribers(db(), parent.statementId, parent);
	const audience = await resolveReplyAudience(db(), newReply, parent, followers);

	return [...audience.keys()].sort();
}

describe('who hears a reply to an answer', () => {
	it('the author and whoever follows the answer, not a host or a visitor on Normal', async () => {
		record('replier', 'a');
		record('host', 'q', { role: Role.admin });
		record('visitor', 'space');
		expect(await heardBy(reply, answer)).toEqual(['author', 'replier']);
	});

	it('someone on Everything, through the channels of their question record', async () => {
		record('host', 'q', { ...EVERYTHING, getInAppNotification: false, getPushNotification: true });
		const followers = await loadSubscribers(db(), 'a', answer);
		const audience = await resolveReplyAudience(db(), reply, answer, followers);
		expect(audience.get('host')).toMatchObject({ inApp: false, push: true, email: false });
	});

	it('Quiet on the question silences the author and a follower', async () => {
		record('replier', 'a');
		record('author', 'q', QUIET);
		record('replier', 'q', { ...QUIET, ...EVERYTHING });
		expect(await heardBy(reply, answer)).toEqual([]);
	});

	it('Mute on the answer wins over Everything on the question', async () => {
		record('host', 'q', EVERYTHING);
		record('host', 'a', QUIET);
		expect(await heardBy(reply, answer)).toEqual(['author']);
	});

	it('an answer record with every channel off counts as muted', async () => {
		record('host', 'q', EVERYTHING);
		record('host', 'a', { getInAppNotification: false });
		expect(await heardBy(reply, answer)).toEqual(['author']);
	});

	it('the author who turned replies off hears nothing, unless on Everything', async () => {
		record('author', 'q', { notifyOnReplies: false });
		expect(await heardBy(reply, answer)).toEqual([]);
		record('author', 'q', { notifyOnReplies: false, ...EVERYTHING });
		expect(await heardBy(reply, answer)).toEqual(['author']);
	});

	it('the replies choice of someone else’s answer changes nothing for a follower', async () => {
		record('replier', 'a');
		record('replier', 'q', { notifyOnReplies: false });
		expect(await heardBy(reply, answer)).toEqual(['author', 'replier']);
	});

	it.each([Role.banned, Role.waiting])('never someone %s on the question', async (role) => {
		record('shutOut', 'q', { ...EVERYTHING, role });
		expect(await heardBy(reply, answer)).toEqual(['author']);
	});

	it('never someone banned from the space, even on Everything', async () => {
		record('shutOut', 'q', EVERYTHING);
		record('shutOut', 'space', { role: Role.banned });
		expect(await heardBy(reply, answer)).toEqual(['author']);
	});

	it('ignores a record stored under an id that is not its own', async () => {
		fake.seed(Collections.statementsSubscribe, 'forged', {
			userId: 'victim',
			statementId: 'q',
			role: Role.member,
			getInAppNotification: true,
			...EVERYTHING,
		});
		expect(await heardBy(reply, answer)).toEqual(['author']);
	});

	it('Quiet on the space does not silence a question inside it', async () => {
		record('author', 'space', QUIET);
		expect(await heardBy(reply, answer)).toEqual(['author']);
	});
});

describe('who hears a reply to a reply', () => {
	it('the writer of that reply, the followers of the answer and people on Everything', async () => {
		record('replier', 'm', { role: Role.admin });
		record('follower', 'a');
		record('host', 'q', EVERYTHING);
		expect(await heardBy(nestedReply, message)).toEqual(['author', 'follower', 'host', 'replier']);
	});

	it('a mute on the answer covers its whole discussion', async () => {
		record('replier', 'm', { role: Role.admin });
		record('replier', 'a', QUIET);
		expect(await heardBy(nestedReply, message)).toEqual(['author']);
	});

	it('in the question’s own discussion, Everything hears it too and Quiet does not', async () => {
		const talk = stmt('t', StatementType.statement, ['space', 'q'], 'talker');
		const toTalk = stmt('tt', StatementType.statement, ['space', 'q', 't'], 'writer');
		record('talker', 't', { role: Role.admin });
		record('quiet', 't');
		record('quiet', 'q', QUIET);
		record('host', 'q', EVERYTHING);
		expect(await heardBy(toTalk, talk)).toEqual(['host', 'talker']);
	});
});

describe('a follow-up question under an answer', () => {
	it('is not a reply: Everything does not add people, Quiet and Mute still apply', async () => {
		const followUp = stmt('fq', StatementType.question, ['space', 'q', 'a'], 'writer');
		record('host', 'q', EVERYTHING);
		record('quiet', 'a');
		record('quiet', 'q', QUIET);
		expect(await heardBy(followUp, answer)).toEqual(['author']);
	});
});

describe('when the choices cannot be read', () => {
	it('delivers to the followers as they are', async () => {
		record('author', 'q', QUIET);
		const followers = await loadSubscribers(db(), 'a', answer);
		const broken = {
			collection: () => {
				throw new Error('unavailable');
			},
		} as unknown as Firestore;
		const audience = await resolveReplyAudience(broken, reply, answer, followers);
		expect([...audience.keys()]).toEqual(['author']);
	});
});

describe('findDiscussion', () => {
	it('finds the nearest answer and the nearest question', async () => {
		const place = await findDiscussion(db(), message);
		expect(place.answer?.statementId).toBe('a');
		expect(place.question?.statementId).toBe('q');
	});

	it('finds no question for an answer that sits directly in a space', async () => {
		const loose = stmt('loose', StatementType.option, ['space'], 'author');
		expect((await findDiscussion(db(), loose)).question).toBeUndefined();
	});
});
