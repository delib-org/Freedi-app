import { Collections, Role, type StudioProcess } from '@freedi/shared-types';
import { asHandler, expectHttpsError, fakeDbFrom } from '../../__tests__/testUtils';
import { ORG, bob, call, makeKit, stranger, viewer } from './processTestKit';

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
import { fn_studioProcessCreate } from '../fn_studioProcessCreate';

const db = fakeDbFrom(dbModule);
const kit = makeKit(db);
const create = asHandler<Record<string, unknown>, { processId: string }>(fn_studioProcessCreate);

beforeEach(() => {
	db.reset();
	kit.seedOrgWithCast();
});

describe('fn_studioProcessCreate', () => {
	it('creates the top question and the process document together', async () => {
		const { processId } = await create(
			call({ organizationId: ORG, name: '  Housing  ', goal: 'Agree on a charter' }),
		);

		const statement = db.read(Collections.statements, processId) as Record<string, unknown>;
		expect(statement.parentId).toBe('top');
		expect(statement.organizationId).toBe(ORG);
		expect(statement.statement).toBe('Housing');
		const process = kit.readProcess(processId);
		expect(process).toMatchObject({
			organizationId: ORG,
			processId,
			name: 'Housing',
			goal: 'Agree on a charter',
			status: 'planning',
			stages: [],
			activityIds: [],
			createdBy: 'alice',
			version: 1,
		});
		expect(process.alreadyHappened).toBeUndefined();
	});

	it('gives every org admin an admin subscription and counts one board card', async () => {
		const { processId } = await create(call({ organizationId: ORG, name: 'A', goal: 'B' }));

		expect(kit.readRole('alice', processId)).toBe(Role.admin);
		expect(kit.readRole('bob', processId)).toBe(Role.admin);
		expect(kit.readRole('viewer', processId)).toBeUndefined();
		expect(
			(db.read(Collections.organizations, ORG) as { questionCount: number }).questionCount,
		).toBe(1);
	});

	it('records alreadyHappened', async () => {
		const { processId } = await create(
			call({ organizationId: ORG, name: 'A', goal: 'B', alreadyHappened: true }),
		);

		expect(kit.readProcess(processId).alreadyHappened).toBe(true);
	});

	it('accepts null for every optional field', async () => {
		const { processId } = await create(
			call({ organizationId: ORG, name: 'A', goal: 'B', alreadyHappened: null, processId: null }),
		);

		expect(kit.readProcess(processId).alreadyHappened).toBeUndefined();
	});

	it('is idempotent for a client-minted processId', async () => {
		const first = await create(
			call({ organizationId: ORG, name: 'A', goal: 'B', processId: 'proc-abc123' }),
		);
		const second = await create(
			call({ organizationId: ORG, name: 'A', goal: 'B', processId: 'proc-abc123' }),
		);

		expect(first.processId).toBe('proc-abc123');
		expect(second.processId).toBe('proc-abc123');
		expect(
			(db.read(Collections.organizations, ORG) as { questionCount: number }).questionCount,
		).toBe(1);
		expect(kit.readProcess('proc-abc123').version).toBe(1);
	});

	it('refuses a processId that is not a safe id, or that another statement holds', async () => {
		await expectHttpsError(
			create(call({ organizationId: ORG, name: 'A', goal: 'B', processId: 'a/b' })),
			'invalid-argument',
		);
		kit.seedStatement('taken-statement-id');
		await expectHttpsError(
			create(call({ organizationId: ORG, name: 'A', goal: 'B', processId: 'taken-statement-id' })),
			'already-exists',
		);
	});

	it('requires a name and a goal', async () => {
		await expectHttpsError(
			create(call({ organizationId: ORG, name: 'A', goal: '   ' })),
			'invalid-argument',
		);
		await expectHttpsError(
			create(call({ organizationId: ORG, name: '  ', goal: 'B' })),
			'invalid-argument',
		);
		await expectHttpsError(create(call({ organizationId: ORG, goal: 'B' })), 'invalid-argument');
	});

	it('is closed to a viewer, a stranger and a signed-out caller', async () => {
		const data = { organizationId: ORG, name: 'A', goal: 'B' };

		await expectHttpsError(create(call(data, viewer)), 'permission-denied');
		await expectHttpsError(create(call(data, stranger)), 'permission-denied');
		await expectHttpsError(create(call(data, null)), 'unauthenticated');
	});

	it('lets an admin who is not the owner create', async () => {
		const { processId } = await create(call({ organizationId: ORG, name: 'A', goal: 'B' }, bob));

		expect((kit.readProcess(processId) as StudioProcess).createdBy).toBe('bob');
	});
});
