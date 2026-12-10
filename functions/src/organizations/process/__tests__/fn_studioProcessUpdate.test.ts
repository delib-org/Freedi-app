import { Collections } from '@freedi/shared-types';
import { asHandler, expectHttpsError, fakeDbFrom } from '../../__tests__/testUtils';
import { ORG, TOP, bob, call, makeKit, stranger, viewer } from './processTestKit';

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
import { fn_studioProcessUpdate } from '../fn_studioProcessUpdate';

const db = fakeDbFrom(dbModule);
const kit = makeKit(db);
const update = asHandler<Record<string, unknown>, { version: number }>(fn_studioProcessUpdate);

function patchProcess(patch: Record<string, unknown>, processId = TOP) {
	return update(call({ organizationId: ORG, processId, patch }));
}

beforeEach(() => {
	db.reset();
	kit.seedOrgWithCast();
	kit.seedOwnedTop(0);
	kit.seedProcess([
		kit.makeStage('stage-aaa'),
		kit.makeStage('stage-bbb'),
		kit.makeStage('stage-ccc'),
	]);
});

describe('fn_studioProcessUpdate', () => {
	it('edits the head and bumps the version', async () => {
		const { version } = await patchProcess({ name: ' New name ', goal: ' New goal ' });

		expect(version).toBe(2);
		expect(kit.readProcess()).toMatchObject({ name: 'New name', goal: 'New goal' });
	});

	it('treats null as absent', async () => {
		await patchProcess({
			name: null,
			goal: null,
			status: null,
			closingNote: null,
			stageOrder: null,
			archived: null,
		});

		expect(kit.readProcess()).toMatchObject({ name: 'Housing', goal: 'Agree', status: 'planning' });
	});

	it('refuses an empty name or goal', async () => {
		await expectHttpsError(patchProcess({ name: '   ' }), 'invalid-argument');
		await expectHttpsError(patchProcess({ goal: '   ' }), 'invalid-argument');
	});

	describe('ending and reopening', () => {
		it('ends with an outcome, a closing note and an end time', async () => {
			await patchProcess({ status: 'goalReached', closingNote: 'We signed.' });

			const process = kit.readProcess();
			expect(process.status).toBe('goalReached');
			expect(process.closingNote).toBe('We signed.');
			expect(process.endedAt).toBeGreaterThan(0);
		});

		it('reopens: running, and the old outcome is gone', async () => {
			await patchProcess({ status: 'goalNotReached', closingNote: 'Not this time.' });

			await patchProcess({ status: 'running' });

			const process = kit.readProcess();
			expect(process.status).toBe('running');
			expect(process.endedAt).toBeUndefined();
			expect(process.closingNote).toBeUndefined();
		});

		it('never goes back to planning once started', async () => {
			await patchProcess({ status: 'running' });

			await expectHttpsError(patchProcess({ status: 'planning' }), 'failed-precondition');
		});
	});

	describe('reorder', () => {
		it('accepts a permutation of the stage ids', async () => {
			await patchProcess({ stageOrder: ['stage-ccc', 'stage-aaa', 'stage-bbb'] });

			expect(kit.readProcess().stages.map((stage) => stage.stageId)).toEqual([
				'stage-ccc',
				'stage-aaa',
				'stage-bbb',
			]);
		});

		it('refuses a missing, repeated or unknown id', async () => {
			await expectHttpsError(
				patchProcess({ stageOrder: ['stage-aaa', 'stage-bbb'] }),
				'invalid-argument',
			);
			await expectHttpsError(
				patchProcess({ stageOrder: ['stage-aaa', 'stage-aaa', 'stage-bbb'] }),
				'invalid-argument',
			);
			await expectHttpsError(
				patchProcess({ stageOrder: ['stage-aaa', 'stage-bbb', 'stage-zzz'] }),
				'invalid-argument',
			);
			expect(kit.readProcess().stages.map((stage) => stage.stageId)).toEqual([
				'stage-aaa',
				'stage-bbb',
				'stage-ccc',
			]);
		});

		it('includes the stages a legacy process derives', async () => {
			db.reset();
			kit.seedOrgWithCast();
			const [one, two] = kit.seedOwnedTop(2);

			await patchProcess({ stageOrder: [`s_${two}`, `s_${one}`] });

			expect(kit.readProcess().stages.map((stage) => stage.stageId)).toEqual([
				`s_${two}`,
				`s_${one}`,
			]);
		});
	});

	describe('archive', () => {
		it('hides an owned top question and keeps the process', async () => {
			await patchProcess({ archived: true });

			expect(kit.readProcess().archived).toBe(true);
			expect((db.read(Collections.statements, TOP) as { hide?: boolean }).hide).toBe(true);

			await patchProcess({ archived: false });

			expect(kit.readProcess().archived).toBe(false);
			expect((db.read(Collections.statements, TOP) as { hide?: boolean }).hide).toBe(false);
		});

		it('gives a linked item back when archived', async () => {
			db.reset();
			kit.seedOrgWithCast();
			kit.seedOrg(ORG, 1);
			kit.seedStatement('linked-q', { organizationId: 'org-elsewhere' });
			db.seed(Collections.organizationActivities, `${ORG}--linked-q`, {
				activityId: `${ORG}--linked-q`,
				organizationId: ORG,
				statementId: 'linked-q',
				statementTitle: 'T',
				addedBy: 'alice',
				addedAt: 1,
				lastUpdate: 1,
				grantedTo: ['bob'],
			});
			kit.seedSubscription('bob', 'linked-q', 'admin' as never);

			await patchProcess({ archived: true }, 'linked-q');

			expect(kit.readLink('linked-q')).toBeUndefined();
			expect(kit.readRole('bob', 'linked-q')).toBe('member');
			expect(
				(db.read(Collections.organizations, ORG) as { questionCount: number }).questionCount,
			).toBe(0);
		});

		it('keeps the link while another process still references it', async () => {
			db.reset();
			kit.seedOrgWithCast();
			kit.seedStatement('linked-q', { organizationId: 'org-elsewhere' });
			db.seed(Collections.organizationActivities, `${ORG}--linked-q`, {
				activityId: `${ORG}--linked-q`,
				organizationId: ORG,
				statementId: 'linked-q',
				statementTitle: 'T',
				addedBy: 'alice',
				addedAt: 1,
				lastUpdate: 1,
				grantedTo: [],
			});
			kit.seedOwnedTop(0);
			kit.seedProcess([
				kit.makeStage('stage-aaa', {
					tool: 'main',
					activities: [
						{
							kind: 'statement',
							activityId: 'linked-q',
							statementId: 'linked-q',
							title: 'T',
							addedBy: 'alice',
							addedAt: 1,
						},
					],
				}),
			]);

			await patchProcess({ archived: true }, 'linked-q');

			expect(kit.readLink('linked-q')).toBeDefined();
		});
	});

	it('refuses a process this organization does not own or link', async () => {
		kit.seedStatement('foreign-top', { organizationId: 'org-elsewhere' });

		await expectHttpsError(patchProcess({ name: 'x' }, 'foreign-top'), 'permission-denied');
		await expectHttpsError(patchProcess({ name: 'x' }, 'missing-id'), 'not-found');
	});

	it('lets an admin, refuses a viewer, a stranger and a signed-out caller', async () => {
		const body = { organizationId: ORG, processId: TOP, patch: { name: 'x' } };

		await update(call(body, bob));
		await expectHttpsError(update(call(body, viewer)), 'permission-denied');
		await expectHttpsError(update(call(body, stranger)), 'permission-denied');
		await expectHttpsError(update(call(body, null)), 'unauthenticated');
	});
});
