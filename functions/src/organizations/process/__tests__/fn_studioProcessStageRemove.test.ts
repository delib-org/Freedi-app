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
import { fn_studioProcessStageRemove } from '../fn_studioProcessStageRemove';

const db = fakeDbFrom(dbModule);
const kit = makeKit(db);
const remove = asHandler<Record<string, unknown>, { removed: boolean }>(
	fn_studioProcessStageRemove,
);

function removeStage(stageId: string, unlinkActivities?: boolean | null) {
	return remove(call({ organizationId: ORG, processId: TOP, stageId, unlinkActivities }));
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
	kit.seedOwnedTop(0);
});

describe('fn_studioProcessStageRemove', () => {
	it('removes an empty stage and takes it out of other stages sources', async () => {
		kit.seedProcess([
			kit.makeStage('stage-aaa'),
			kit.makeStage('stage-bbb', { sourceStageIds: ['stage-aaa'] }),
		]);

		const result = await removeStage('stage-aaa');

		expect(result).toEqual({ removed: true });
		const process = kit.readProcess();
		expect(process.stages.map((stage) => stage.stageId)).toEqual(['stage-bbb']);
		expect(process.stages[0].sourceStageIds).toEqual([]);
		expect(process.version).toBe(2);
	});

	it('is idempotent and writes nothing the second time', async () => {
		kit.seedProcess([kit.makeStage('stage-aaa')]);
		await removeStage('stage-aaa');
		const versionAfterFirst = kit.readProcess().version;

		const second = await removeStage('stage-aaa');

		expect(second).toEqual({ removed: false });
		expect(kit.readProcess().version).toBe(versionAfterFirst);
	});

	it('accepts a null unlinkActivities', async () => {
		kit.seedProcess([kit.makeStage('stage-aaa')]);

		expect(await removeStage('stage-aaa', null)).toEqual({ removed: true });
	});

	it('refuses a stage with activities unless told to unlink them', async () => {
		kit.seedProcess([
			kit.makeStage('stage-aaa', { tool: 'main', activities: [statementRef('q1')] }),
		]);

		await expectHttpsError(removeStage('stage-aaa'), 'failed-precondition');
		await expectHttpsError(removeStage('stage-aaa', false), 'failed-precondition');
		expect(kit.readProcess().stages).toHaveLength(1);
	});

	it('unlinks activities and gives back what a stage link granted', async () => {
		kit.seedStatement('q1', { organizationId: 'org-elsewhere' });
		kit.seedSubscription('bob', 'q1', Role.admin);
		db.seed(Collections.organizationActivities, `${ORG}--q1`, {
			activityId: `${ORG}--q1`,
			organizationId: ORG,
			statementId: 'q1',
			statementTitle: 'q1',
			addedBy: 'alice',
			addedAt: 1,
			lastUpdate: 1,
			grantedTo: ['bob'],
			viaProcess: true,
		});
		kit.seedProcess([
			kit.makeStage('stage-aaa', { tool: 'main', activities: [statementRef('q1')] }),
		]);

		await removeStage('stage-aaa', true);

		expect(kit.readProcess().stages).toHaveLength(0);
		expect(kit.readLink('q1')).toBeUndefined();
		expect(kit.readRole('bob', 'q1')).toBe(Role.member);
	});

	it('keeps a board card that is not a stage link', async () => {
		kit.seedStatement('q1', { organizationId: 'org-elsewhere' });
		db.seed(Collections.organizationActivities, `${ORG}--q1`, {
			activityId: `${ORG}--q1`,
			organizationId: ORG,
			statementId: 'q1',
			statementTitle: 'q1',
			addedBy: 'alice',
			addedAt: 1,
			lastUpdate: 1,
			grantedTo: [],
		});
		kit.seedProcess([
			kit.makeStage('stage-aaa', { tool: 'main', activities: [statementRef('q1')] }),
		]);

		await removeStage('stage-aaa', true);

		expect(kit.readLink('q1')).toBeDefined();
	});

	it('detaches children of the top so the stage is not derived back', async () => {
		db.reset();
		kit.seedOrgWithCast();
		const [child] = kit.seedOwnedTop(1);

		await removeStage(`s_${child}`, true);

		const process = kit.readProcess();
		expect(process.stages).toHaveLength(0);
		expect(process.detachedActivityIds).toEqual([child]);
	});

	it('is closed to a viewer, a stranger and a signed-out caller', async () => {
		kit.seedProcess([kit.makeStage('stage-aaa')]);
		const body = { organizationId: ORG, processId: TOP, stageId: 'stage-aaa' };

		await expectHttpsError(remove(call(body, viewer)), 'permission-denied');
		await expectHttpsError(remove(call(body, stranger)), 'permission-denied');
		await expectHttpsError(remove(call(body, null)), 'unauthenticated');
		expect(kit.readProcess().stages).toHaveLength(1);
	});
});
