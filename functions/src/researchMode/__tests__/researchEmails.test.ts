import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Firestore } from 'firebase-admin/firestore';
import { NotificationFrequency, type NotificationQueueItem } from '@freedi/shared-types';

const mockRoute = jest.fn(async (_item: Fields) => [{ success: true }]);
jest.mock('firebase-admin/firestore', () => ({
	FieldPath: { documentId: () => 'id' },
	FieldValue: { delete: () => undefined },
	getFirestore: () => ({}),
}));
jest.mock('../../engagement/notifications/channelRouter', () => ({
	routeToChannels: (item: Fields) => mockRoute(item),
}));
jest.mock('../../notifications/subscriberDelivery', () => ({
	isRecipientExcluded: async () => false,
}));

import { mayStillReceive } from '../researchEmailAccess';
import { deliverDueResearchEmails, deliverResearchEmail } from '../researchEmails';

type Fields = Record<string, unknown>;
let docs: Record<string, Fields | undefined>;
let rows: Record<string, Fields>;
const ref = (name: string, id: string) => ({
	get: async () => ({
		data: () => (name === 'notificationQueue' ? rows[id] : docs[`${name}/${id}`]),
	}),
	update: async (change: Fields) => void Object.assign(rows[id], change),
});
type Ref = ReturnType<typeof ref>;
const transaction = {
	get: (r: Ref) => r.get(),
	update: (r: Ref, change: Fields) => void r.update(change),
};
const db = {
	doc: (path: string) => ({ get: async () => ({ data: () => docs[path] }) }),
	runTransaction: (run: (t: typeof transaction) => unknown) => run(transaction),
	collection: (name: string) => {
		const query = (status?: unknown) => ({
			doc: (id: string) => ref(name, id),
			where: (field: string, _op: string, value: unknown) =>
				query(field === 'status' ? value : status),
			limit: () => query(status),
			get: async () => ({
				docs: Object.entries(rows)
					.filter(([, row]) => row.status === status)
					.map(([id]) => ({ id })),
			}),
		});

		return query();
	},
} as unknown as Firestore;
const item = { userId: 'u', statementId: 'd' } as NotificationQueueItem;
const settings = (change: Fields) => {
	docs['statements/d'] = { creatorId: 'owner', signSettings: { researchMode: true, ...change } };
};

beforeEach(() => {
	docs = { 'researchFollowers/d--u': { frequency: NotificationFrequency.DAILY } };
	settings({});
});

describe('mayStillReceive', () => {
	it('lets a follower of a readable document receive', async () => {
		expect(await mayStillReceive(db, item)).toBe(true);
	});

	it.each<[string, () => void]>([
		['the mode is off', () => settings({ researchMode: false })],
		['the document is gone', () => (docs['statements/d'] = undefined)],
		[
			'their invitation ended',
			() =>
				(docs['researchFollowers/d--u'] = {
					frequency: NotificationFrequency.DAILY,
					isAutomatic: true,
				}),
		],
		['it is hidden', () => settings({ isHidden: true })],
		['it is private and they are no member', () => settings({ isPublic: false })],
		['they are banned', () => (docs['signBlocklist/d/users/u'] = {})],
		[
			'they stopped',
			() => (docs['researchFollowers/d--u'] = { frequency: NotificationFrequency.NONE }),
		],
		['their data was removed', () => (docs['researchFollowers/d--u'] = undefined)],
		['they muted everything', () => (docs['notificationSettings/u'] = { muted: true })],
	])('sends nothing when %s', async (_why, change) => {
		change();
		expect(await mayStillReceive(db, item)).toBe(false);
	});

	it('lets members and collaborators of a private document receive', async () => {
		settings({ isPublic: false });
		docs['statementsSubscribe/u--d'] = { role: 'member' };
		expect(await mayStillReceive(db, item)).toBe(true);
		settings({ isHidden: true });
		docs['documentCollaborators/d/collaborators/u'] = {};
		expect(await mayStillReceive(db, item)).toBe(true);
	});
});

describe('delivery', () => {
	const NOW = 10_000_000;
	const row = (change: Fields = {}): Fields => ({
		userId: 'u',
		statementId: 'd',
		status: 'pending',
		deliverAt: 5,
		createdAt: 1,
		emailHtml: 'a<!--sections-->b',
		emailSections: [
			{ statementId: 'kept', html: 'KEPT' },
			{ statementId: 'deleted', html: 'DELETED' },
		],
		...change,
	});
	beforeEach(() => {
		mockRoute.mockReset();
		mockRoute.mockResolvedValue([{ success: true }]);
		docs['statements/p'] = {
			statementId: 'p',
			parentId: 'd',
			statementType: 'paragraph',
			statement: 'x',
		};
		const option = { parentId: 'p', statementType: 'option', statement: 'y', researchScore: {} };
		docs['statements/kept'] = { ...option, statementId: 'kept' };
		docs['statements/deleted'] = { ...option, statementId: 'deleted', hide: true };
		rows = { research_a: row() };
	});

	it('leaves out what was deleted, and keeps no text afterwards', async () => {
		await deliverResearchEmail('research_a', db, NOW);
		expect(mockRoute.mock.calls[0][0].emailHtml).toBe('aKEPTb');
		expect(rows.research_a).toMatchObject({
			status: 'sent',
			emailHtml: undefined,
			emailSections: undefined,
		});
	});

	it('sends nothing when all of it is gone', async () => {
		docs['statements/kept'] = undefined;
		await deliverResearchEmail('research_a', db, NOW);
		expect(mockRoute).not.toHaveBeenCalled();
		expect(rows.research_a.status).toBe('skipped');
	});

	it('is sent once, and not before its hour', async () => {
		rows.research_b = row({ deliverAt: NOW + 1 });
		await Promise.all([
			deliverResearchEmail('research_a', db, NOW),
			deliverResearchEmail('research_b', db, NOW),
		]);
		await deliverResearchEmail('research_a', db, NOW);
		expect(mockRoute).toHaveBeenCalledTimes(1);
	});

	it('tries again what failed or was cut off, three times', async () => {
		mockRoute.mockResolvedValue([{ success: false }]);
		rows.research_stuck = row({ status: 'processing', processedAt: 1 });
		rows.research_busy = row({ status: 'processing', processedAt: NOW });
		rows.other = row();
		for (let hour = 0; hour < 5; hour++) await deliverDueResearchEmails(db, NOW);
		expect(mockRoute).toHaveBeenCalledTimes(6);
		expect(rows.research_a.status).toBe('failed');
		expect(rows.research_busy.status).toBe('processing');
		expect(rows.other.status).toBe('pending');
	});
});
