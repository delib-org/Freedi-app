import { Collections, type StudioProcessActivityRef } from '@freedi/shared-types';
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
jest.mock('../../../index', () => ({ db: {} }));
jest.mock('../../../utils/httpAuth', () => ({ isSystemAdmin: jest.fn(async () => false) }));

import * as dbModule from '../../../db';
import { isSystemAdmin } from '../../../utils/httpAuth';
import { applyFullExport } from '../../../fn_fullExport';
import { fn_studioActivityExport } from '../fn_studioActivityExport';

const db = fakeDbFrom(dbModule);
const kit = makeKit(db);
const exportActivity = asHandler<
	Record<string, unknown>,
	{ mainStatement: { statementId: string }; subStatements: unknown[]; meta: { total: number } }
>(fn_studioActivityExport);

const statementRef: StudioProcessActivityRef = {
	kind: 'statement',
	activityId: 'q1',
	statementId: 'q1',
	title: 'q1',
	addedBy: 'alice',
	addedAt: 1,
};
const surveyRef: StudioProcessActivityRef = {
	kind: 'survey',
	activityId: 's1',
	surveyId: 's1',
	statementId: 'sq1',
	questionIds: ['sq1', 'sq2'],
	title: 'survey',
	addedBy: 'alice',
	addedAt: 1,
};

function seedAnswer(id: string, parentId: string, extra: Record<string, unknown> = {}): void {
	db.seed(Collections.statements, id, {
		statementId: id,
		parentId,
		topParentId: parentId,
		statementType: 'option',
		statement: `answer ${id}`,
		creatorId: 'carol',
		createdAt: 1,
		lastUpdate: 1,
		consensus: 0.5,
		...extra,
	});
}

function body(activityId: string, questionId: string) {
	return { organizationId: ORG, processId: TOP, activityId, questionId };
}

beforeEach(() => {
	db.reset();
	jest.mocked(isSystemAdmin).mockResolvedValue(false);
	kit.seedOrgWithCast();
	kit.seedOrg(ORG, 4);
	kit.seedOwnedTop(0);
	kit.seedStatement('q1', { creatorId: 'alice' });
	kit.seedStatement('sq1', { creatorId: 'alice' });
	kit.seedStatement('sq2', { creatorId: 'alice' });
	kit.seedStatement('other', { creatorId: 'alice' });
	seedAnswer('a1', 'q1');
	seedAnswer('a2', 'q1', { hide: true });
	seedAnswer('p1', 'q1', { statementType: 'paragraph' });
	seedAnswer('b1', 'sq2');
	kit.seedProcess([
		kit.makeStage('stage-aaa', { tool: 'main', activities: [statementRef, surveyRef] }),
	]);
});

describe('fn_studioActivityExport', () => {
	it('lets an org owner and an org admin export a statement activity', async () => {
		const asOwner = await exportActivity(call(body('q1', 'q1')));
		const asAdmin = await exportActivity(call(body('q1', 'q1'), { ...stranger, uid: 'bob' }));

		expect(asOwner.mainStatement.statementId).toBe('q1');
		expect(asOwner.meta.total).toBe(2);
		expect(asAdmin.meta.total).toBe(2);
	});

	it('exports one question of a survey', async () => {
		const result = await exportActivity(call(body('s1', 'sq2')));

		expect(result.mainStatement.statementId).toBe('sq2');
		expect(result.subStatements).toHaveLength(1);
	});

	it('refuses a viewer, a stranger and an anonymous caller', async () => {
		await expectHttpsError(exportActivity(call(body('q1', 'q1'), viewer)), 'permission-denied');
		await expectHttpsError(exportActivity(call(body('q1', 'q1'), stranger)), 'permission-denied');
		await expectHttpsError(exportActivity(call(body('q1', 'q1'), null)), 'unauthenticated');
	});

	it('lets a system admin who is not a member export', async () => {
		jest.mocked(isSystemAdmin).mockResolvedValue(true);

		const result = await exportActivity(call(body('q1', 'q1'), stranger));

		expect(result.mainStatement.statementId).toBe('q1');
	});

	it('refuses an activity that is not in the process', async () => {
		await expectHttpsError(exportActivity(call(body('other', 'other'))), 'not-found');
	});

	it('refuses a question that is not part of the activity', async () => {
		await expectHttpsError(exportActivity(call(body('q1', 'other'))), 'not-found');
		await expectHttpsError(exportActivity(call(body('s1', 'q1'))), 'not-found');
	});

	it('refuses a malformed request', async () => {
		await expectHttpsError(exportActivity(call({ organizationId: ORG })), 'invalid-argument');
	});

	it('produces the same rows as the Main app fullExport', async () => {
		const studio = await exportActivity(call(body('q1', 'q1')));
		const main = await applyFullExport(
			db as unknown as Parameters<typeof applyFullExport>[0],
			'alice',
			{ statementId: 'q1' },
		);

		expect(studio.mainStatement).toEqual(main.mainStatement);
		expect(studio.subStatements).toEqual(main.subStatements);
		expect({ ...studio.meta, exportedAt: 0 }).toEqual({ ...main.meta, exportedAt: 0 });
	});
});
