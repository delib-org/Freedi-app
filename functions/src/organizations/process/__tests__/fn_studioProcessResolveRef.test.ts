import { Collections } from '@freedi/shared-types';
import { asHandler, expectHttpsError, fakeDbFrom } from '../../__tests__/testUtils';
import { ORG, call, makeKit, stranger, viewer } from './processTestKit';

jest.mock('firebase-functions/v2/https', () => {
	const { MockHttpsError } = jest.requireActual('./processTestKit');

	return { onCall: (_opts: unknown, handler: unknown) => handler, HttpsError: MockHttpsError };
});
jest.mock('../../../db', () => {
	const { createFakeDb } = jest.requireActual('../../__tests__/fakeFirestore');

	return { db: createFakeDb() };
});
jest.mock('../../../utils/httpAuth', () => ({ isSystemAdmin: jest.fn(async () => false) }));

import * as dbModule from '../../../db';
import { fn_studioProcessResolveRef } from '../fn_studioProcessResolveRef';

const db = fakeDbFrom(dbModule);
const kit = makeKit(db);
const resolve = asHandler<Record<string, unknown>, { items: Array<Record<string, unknown>> }>(
	fn_studioProcessResolveRef,
);

function totalDocs(): number {
	return Array.from(db.store.values()).reduce((sum, docs) => sum + docs.size, 0);
}

beforeEach(() => {
	db.reset();
	kit.seedOrgWithCast();
});

describe('fn_studioProcessResolveRef', () => {
	it('answers one item per ref, in order, with the tool and the title', async () => {
		kit.seedStatement('doc1', { creatorId: 'bob', statementType: 'document', title: 'Charter' });
		kit.seedStatement('sq', { creatorId: 'bob' });
		kit.seedSurvey('s1', ['sq'], 'Survey title');
		kit.seedTable('t1', 'alice', 'Registration');

		const { items } = await resolve(
			call({
				organizationId: ORG,
				refs: [
					{ kind: 'statement', id: 'doc1' },
					{ kind: 'survey', id: 's1' },
					{ kind: 'tableAssignment', id: 't1' },
				],
			}),
		);

		expect(items).toEqual([
			{ kind: 'statement', activityId: 'doc1', title: 'Charter', tool: 'sign', allowed: true },
			{
				kind: 'survey',
				activityId: 'sq',
				title: 'Survey title',
				tool: 'massConsensus',
				allowed: true,
			},
			{
				kind: 'tableAssignment',
				activityId: 't1',
				title: 'Registration',
				tool: 'tables',
				allowed: true,
			},
		]);
	});

	it('reports a refusal as data, not as an error', async () => {
		kit.seedStatement('strange', { creatorId: 'nobody' });

		const { items } = await resolve(
			call({
				organizationId: ORG,
				refs: [
					{ kind: 'statement', id: 'strange' },
					{ kind: 'statement', id: 'ghost' },
				],
			}),
		);

		expect(items[0]).toMatchObject({ allowed: false, reason: 'not-in-organization' });
		expect(items[1]).toMatchObject({ allowed: false, reason: 'not-found' });
	});

	it('writes nothing', async () => {
		kit.seedStatement('q1', { creatorId: 'bob' });
		kit.seedStatement('sq', { creatorId: 'bob' });
		kit.seedSurvey('s1', ['sq']);
		const before = totalDocs();

		await resolve(
			call({
				organizationId: ORG,
				refs: [
					{ kind: 'statement', id: 'q1' },
					{ kind: 'survey', id: 's1' },
				],
			}),
		);

		expect(totalDocs()).toBe(before);
		expect(db.store.get(Collections.organizationActivities)?.size ?? 0).toBe(0);
	});

	it('refuses an empty or oversized refs list', async () => {
		await expectHttpsError(resolve(call({ organizationId: ORG, refs: [] })), 'invalid-argument');
		await expectHttpsError(
			resolve(
				call({
					organizationId: ORG,
					refs: Array.from({ length: 41 }, (_, i) => ({ kind: 'statement', id: `x${i}` })),
				}),
			),
			'invalid-argument',
		);
		await expectHttpsError(
			resolve(call({ organizationId: ORG, refs: [{ kind: 'bogus', id: 'x' }] })),
			'invalid-argument',
		);
	});

	it('is closed to a viewer, a stranger and a signed-out caller', async () => {
		const body = { organizationId: ORG, refs: [{ kind: 'statement', id: 'q1' }] };

		await expectHttpsError(resolve(call(body, viewer)), 'permission-denied');
		await expectHttpsError(resolve(call(body, stranger)), 'permission-denied');
		await expectHttpsError(resolve(call(body, null)), 'unauthenticated');
	});
});
