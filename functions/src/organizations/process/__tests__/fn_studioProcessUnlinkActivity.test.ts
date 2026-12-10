import { Collections, Role, type StudioProcessActivityRef } from '@freedi/shared-types';
import { asHandler, expectHttpsError, fakeDbFrom } from '../../__tests__/testUtils';
import { ORG, TOP, call, makeKit, stranger, viewer } from './processTestKit';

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
import { fn_studioProcessLinkActivity } from '../fn_studioProcessLinkActivity';
import { fn_studioProcessUnlinkActivity } from '../fn_studioProcessUnlinkActivity';

const db = fakeDbFrom(dbModule);
const kit = makeKit(db);
const link = asHandler<Record<string, unknown>, { activityIds: string[] }>(
	fn_studioProcessLinkActivity,
);
const unlink = asHandler<Record<string, unknown>, { removed: boolean }>(
	fn_studioProcessUnlinkActivity,
);

function unlinkFrom(stageId: string, activityId: string, processId = TOP) {
	return unlink(call({ organizationId: ORG, processId, stageId, activityId }));
}

function boardCount(): number {
	return (db.read(Collections.organizations, ORG) as { questionCount: number }).questionCount;
}

function statementRef(id: string): StudioProcessActivityRef {
	return {
		kind: 'statement',
		activityId: id,
		statementId: id,
		title: id,
		addedBy: 'alice',
		addedAt: 1,
	};
}

beforeEach(() => {
	db.reset();
	kit.seedOrgWithCast();
	kit.seedOrg(ORG, 4);
	kit.seedOwnedTop(0);
	kit.seedStatement('q1', { creatorId: 'bob' });
	kit.seedProcess([kit.makeStage('stage-aaa', { tool: 'main' })]);
});

describe('fn_studioProcessUnlinkActivity', () => {
	async function linkQ1(): Promise<void> {
		await link(
			call({
				organizationId: ORG,
				processId: TOP,
				stageId: 'stage-aaa',
				refs: [{ kind: 'statement', id: 'q1' }],
			}),
		);
	}

	it('removes the reference and gives back what the stage link granted', async () => {
		await linkQ1();
		expect(kit.readRole('alice', 'q1')).toBe(Role.admin);

		const result = await unlinkFrom('stage-aaa', 'q1');

		expect(result).toEqual({ removed: true });
		expect(kit.readProcess().stages[0].activities).toHaveLength(0);
		expect(kit.readProcess().activityIds).toEqual([]);
		expect(kit.readLink('q1')).toBeUndefined();
		expect(kit.readRole('alice', 'q1')).toBe(Role.member);
		expect(kit.readRole('bob', 'q1')).toBe(Role.member);
		expect(boardCount()).toBe(4);
	});

	it('is idempotent', async () => {
		await linkQ1();
		await unlinkFrom('stage-aaa', 'q1');
		const version = kit.readProcess().version;

		expect(await unlinkFrom('stage-aaa', 'q1')).toEqual({ removed: false });
		expect(await unlinkFrom('stage-gone', 'q1')).toEqual({ removed: false });
		expect(kit.readProcess().version).toBe(version);
	});

	it('keeps the record and the grants while another process of the organization still references it', async () => {
		await linkQ1();
		kit.seedStatement('other-top', { organizationId: ORG });
		kit.seedProcess(
			[kit.makeStage('stage-zzz', { tool: 'main', activities: [statementRef('q1')] })],
			{},
			'other-top',
		);

		await unlinkFrom('stage-aaa', 'q1');

		expect(kit.readLink('q1')).toBeDefined();
		expect(kit.readRole('alice', 'q1')).toBe(Role.admin);
		expect(kit.readProcess().stages[0].activities).toHaveLength(0);
	});

	it('keeps a record that is a real board card', async () => {
		db.seed(Collections.organizationActivities, `${ORG}--q1`, {
			activityId: `${ORG}--q1`,
			organizationId: ORG,
			statementId: 'q1',
			statementTitle: 'q1',
			addedBy: 'alice',
			addedAt: 1,
			lastUpdate: 1,
			grantedTo: ['alice'],
		});
		kit.seedProcess([
			kit.makeStage('stage-aaa', { tool: 'main', activities: [statementRef('q1')] }),
		]);

		await unlinkFrom('stage-aaa', 'q1');

		expect(kit.readLink('q1')).toBeDefined();
	});

	it('leaves a Tables reference without touching any record', async () => {
		kit.seedTable('t1', 'alice');
		kit.seedProcess([
			kit.makeStage('stage-t', {
				tool: 'tables',
				activities: [
					{
						kind: 'tableAssignment',
						activityId: 't1',
						tableAssignmentId: 't1',
						title: 'T',
						addedBy: 'alice',
						addedAt: 1,
					},
				],
			}),
		]);

		expect(await unlinkFrom('stage-t', 't1')).toEqual({ removed: true });
		expect(kit.readProcess().stages[0].activities).toHaveLength(0);
	});

	it('detaches a child of the top, so it does not come back as a stage', async () => {
		db.reset();
		kit.seedOrgWithCast();
		const [child] = kit.seedOwnedTop(1);

		await unlinkFrom(`s_${child}`, child);

		const process = kit.readProcess();
		expect(process.detachedActivityIds).toEqual([child]);
		expect(process.stages[0].activities).toHaveLength(0);

		await link(
			call({
				organizationId: ORG,
				processId: TOP,
				stageId: `s_${child}`,
				refs: [{ kind: 'statement', id: child }],
			}),
		);

		expect(kit.readProcess().stages[0].activities.map((ref) => ref.activityId)).toEqual([child]);
		expect(kit.readProcess().detachedActivityIds).toEqual([]);
	});

	it('is closed to a viewer, a stranger and a signed-out caller', async () => {
		await linkQ1();
		const body = { organizationId: ORG, processId: TOP, stageId: 'stage-aaa', activityId: 'q1' };

		await expectHttpsError(unlink(call(body, viewer)), 'permission-denied');
		await expectHttpsError(unlink(call(body, stranger)), 'permission-denied');
		await expectHttpsError(unlink(call(body, null)), 'unauthenticated');
		expect(kit.readProcess().stages[0].activities).toHaveLength(1);
	});
});
