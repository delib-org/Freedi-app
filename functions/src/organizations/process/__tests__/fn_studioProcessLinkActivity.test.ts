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
import { isSystemAdmin } from '../../../utils/httpAuth';
import { fn_studioProcessLinkActivity } from '../fn_studioProcessLinkActivity';

const db = fakeDbFrom(dbModule);
const kit = makeKit(db);
const mockIsSystemAdmin = isSystemAdmin as jest.MockedFunction<typeof isSystemAdmin>;
const link = asHandler<Record<string, unknown>, { activityIds: string[]; version: number }>(
	fn_studioProcessLinkActivity,
);

type RefInput = { kind: string; id: string; label?: string | null; tool?: string | null };

function linkInto(stageId: string, refs: RefInput[], move?: boolean | null) {
	return link(call({ organizationId: ORG, processId: TOP, stageId, refs, move }));
}

function stageRefs(stageId: string): StudioProcessActivityRef[] {
	return kit.readProcess().stages.find((stage) => stage.stageId === stageId)?.activities ?? [];
}

function boardCount(): number {
	return (db.read(Collections.organizations, ORG) as { questionCount: number }).questionCount;
}

beforeEach(() => {
	db.reset();
	mockIsSystemAdmin.mockReset();
	mockIsSystemAdmin.mockResolvedValue(false);
	kit.seedOrgWithCast();
	kit.seedOrg(ORG, 4);
	kit.seedOwnedTop(0);
});

describe('fn_studioProcessLinkActivity', () => {
	describe('a statement of a trusted author', () => {
		beforeEach(() => {
			kit.seedStatement('q1', { creatorId: 'bob', title: 'Rent ideas' });
			kit.seedProcess([kit.makeStage('stage-aaa', { tool: 'main' })]);
		});

		it('adds the reference with its stored title and label', async () => {
			const result = await linkInto('stage-aaa', [
				{ kind: 'statement', id: 'q1', label: ' Table 3 ' },
			]);

			expect(result.activityIds).toEqual(['q1']);
			expect(stageRefs('stage-aaa')).toEqual([
				expect.objectContaining({
					kind: 'statement',
					activityId: 'q1',
					statementId: 'q1',
					title: 'Rent ideas',
					label: 'Table 3',
					addedBy: 'alice',
				}),
			]);
			expect(kit.readProcess().activityIds).toEqual(['q1']);
			expect(kit.readProcess().version).toBe(2);
		});

		it('writes the link record with viaProcess, grants every org admin, and does not count a board card', async () => {
			kit.seedStatement('q2', { creatorId: 'bob' });

			await linkInto('stage-aaa', [{ kind: 'statement', id: 'q2' }]);

			expect(kit.readLink('q2')).toMatchObject({ viaProcess: true, statementId: 'q2' });
			expect(kit.readRole('alice', 'q2')).toBe(Role.admin);
			expect(kit.readRole('bob', 'q2')).toBe(Role.admin);
			expect(boardCount()).toBe(4);
		});

		it('is idempotent: linking the same ref twice keeps one reference and relabels', async () => {
			await linkInto('stage-aaa', [{ kind: 'statement', id: 'q1', label: 'A' }]);
			await linkInto('stage-aaa', [{ kind: 'statement', id: 'q1', label: 'B' }]);

			expect(stageRefs('stage-aaa')).toHaveLength(1);
			expect(stageRefs('stage-aaa')[0].label).toBe('B');
		});

		it('keeps the label when none is sent, clears it with an empty one, and accepts null', async () => {
			await linkInto('stage-aaa', [{ kind: 'statement', id: 'q1', label: 'A' }]);

			await linkInto('stage-aaa', [{ kind: 'statement', id: 'q1', label: null }]);
			expect(stageRefs('stage-aaa')[0].label).toBe('A');

			await linkInto('stage-aaa', [{ kind: 'statement', id: 'q1', label: '' }]);
			expect(stageRefs('stage-aaa')[0].label).toBeUndefined();
		});

		it('relabels a reference whose activity no longer exists', async () => {
			await linkInto('stage-aaa', [{ kind: 'statement', id: 'q1', label: 'A' }]);
			db.store.get(Collections.statements)?.delete('q1');

			await linkInto('stage-aaa', [{ kind: 'statement', id: 'q1', label: 'B' }]);

			expect(stageRefs('stage-aaa')[0].label).toBe('B');
		});
	});

	describe('all or nothing', () => {
		beforeEach(() => {
			kit.seedStatement('q1', { creatorId: 'bob' });
			kit.seedStatement('q2', { creatorId: 'bob' });
			kit.seedStatement('stranger-q', { creatorId: 'nobody' });
			kit.seedProcess([kit.makeStage('stage-aaa', { tool: 'main' })]);
		});

		it('adds twelve refs in one call', async () => {
			for (let index = 0; index < 12; index++)
				kit.seedStatement(`many${index}`, { creatorId: 'bob' });

			const result = await linkInto(
				'stage-aaa',
				Array.from({ length: 12 }, (_, index) => ({ kind: 'statement', id: `many${index}` })),
			);

			expect(result.activityIds).toHaveLength(12);
			expect(stageRefs('stage-aaa')).toHaveLength(12);
		});

		it('adds none when one ref is refused, and names the odd one', async () => {
			let caught: { code?: string; details?: unknown } | undefined;
			try {
				await linkInto('stage-aaa', [
					{ kind: 'statement', id: 'q1' },
					{ kind: 'statement', id: 'stranger-q' },
					{ kind: 'statement', id: 'q2' },
				]);
			} catch (error) {
				caught = error as { code?: string; details?: unknown };
			}

			expect(caught?.code).toBe('permission-denied');
			expect(caught?.details).toMatchObject({
				kind: 'statement',
				id: 'stranger-q',
				reason: 'not-in-organization',
			});
			expect(stageRefs('stage-aaa')).toHaveLength(0);
			expect(kit.readLink('q1')).toBeUndefined();
			expect(kit.readLink('q2')).toBeUndefined();
			expect(kit.readRole('alice', 'q1')).toBeUndefined();
		});

		it('adds none when one ref is not found', async () => {
			await expectHttpsError(
				linkInto('stage-aaa', [
					{ kind: 'statement', id: 'q1' },
					{ kind: 'statement', id: 'ghost' },
				]),
				'not-found',
			);
			expect(stageRefs('stage-aaa')).toHaveLength(0);
			expect(kit.readLink('q1')).toBeUndefined();
		});

		it('adds a second tool to the stage when a ref of another tool is linked', async () => {
			kit.seedTable('t1', 'alice');

			await linkInto('stage-aaa', [
				{ kind: 'statement', id: 'q1' },
				{ kind: 'tableAssignment', id: 't1' },
			]);

			const stage = kit.readProcess().stages[0];
			expect(stage.tools).toEqual(['main', 'tables']);
			expect(stage.tool).toBe('main');
			expect(stageRefs('stage-aaa').map((ref) => ref.tool)).toEqual(['main', 'tables']);
		});

		it('adds the tool to a stage that already stores `tools`', async () => {
			kit.seedTable('t1', 'alice');
			kit.seedProcess([kit.makeStage('stage-aaa', { tool: 'main', tools: ['main'] })]);

			await linkInto('stage-aaa', [{ kind: 'tableAssignment', id: 't1' }]);

			expect(kit.readProcess().stages[0]).toMatchObject({
				tool: 'main',
				tools: ['main', 'tables'],
			});
		});

		it('adds a tool to a legacy stage that has only `tool`', async () => {
			kit.seedTable('t1', 'alice');

			await linkInto('stage-aaa', [{ kind: 'tableAssignment', id: 't1' }]);

			expect(kit.readProcess().stages[0]).toMatchObject({
				tool: 'main',
				tools: ['main', 'tables'],
			});
		});

		it('links into an outside stage and adds the tool', async () => {
			kit.seedProcess([kit.makeStage('stage-out', { tool: 'outside' })]);

			await linkInto('stage-out', [{ kind: 'statement', id: 'q1' }]);

			expect(kit.readProcess().stages[0].tools).toEqual(['outside', 'main']);
		});

		it('stores an accepted tool hint and falls back for a hint that does not fit', async () => {
			kit.seedStatement('q2', { creatorId: 'bob' });

			await linkInto('stage-aaa', [
				{ kind: 'statement', id: 'q1', tool: 'join' },
				{ kind: 'statement', id: 'q2', tool: 'class' },
			]);

			expect(stageRefs('stage-aaa').map((ref) => ref.tool)).toEqual(['join', 'main']);
			expect(kit.readProcess().stages[0].tools).toEqual(['main', 'join']);
		});

		it('refuses more than a stage can hold, before writing any record', async () => {
			for (let index = 0; index < 40; index++)
				kit.seedStatement(`fill${index}`, { creatorId: 'bob' });
			await linkInto(
				'stage-aaa',
				Array.from({ length: 40 }, (_, index) => ({ kind: 'statement', id: `fill${index}` })),
			);

			await expectHttpsError(
				linkInto('stage-aaa', [{ kind: 'statement', id: 'q1' }]),
				'resource-exhausted',
			);
			expect(kit.readLink('q1')).toBeUndefined();
		});
	});

	describe('an activity in another stage', () => {
		beforeEach(() => {
			kit.seedStatement('q1', { creatorId: 'bob' });
			kit.seedProcess([
				kit.makeStage('stage-aaa', { tool: 'main' }),
				kit.makeStage('stage-bbb', { tool: 'main' }),
			]);
		});

		it('is refused with already-exists and the holding stage', async () => {
			await linkInto('stage-aaa', [{ kind: 'statement', id: 'q1' }]);

			let caught: { code?: string; details?: unknown } | undefined;
			try {
				await linkInto('stage-bbb', [{ kind: 'statement', id: 'q1' }]);
			} catch (error) {
				caught = error as { code?: string; details?: unknown };
			}

			expect(caught?.code).toBe('already-exists');
			expect(caught?.details).toMatchObject({ stageId: 'stage-aaa', activityId: 'q1' });
			expect(stageRefs('stage-bbb')).toHaveLength(0);
		});

		it('moves with move: true, keeping one copy', async () => {
			await linkInto('stage-aaa', [{ kind: 'statement', id: 'q1' }]);

			await linkInto('stage-bbb', [{ kind: 'statement', id: 'q1' }], true);

			expect(stageRefs('stage-aaa')).toHaveLength(0);
			expect(stageRefs('stage-bbb')).toHaveLength(1);
			expect(kit.readProcess().activityIds).toEqual(['q1']);
		});

		it('moves a child of the top out of the stage derived from it', async () => {
			db.reset();
			kit.seedOrgWithCast();
			kit.seedOrg(ORG, 1);
			const [child] = kit.seedOwnedTop(1);
			kit.seedProcess([kit.makeStage('stage-aaa', { tool: 'main' })]);

			await expectHttpsError(
				linkInto('stage-aaa', [{ kind: 'statement', id: child }]),
				'already-exists',
			);
			await linkInto('stage-aaa', [{ kind: 'statement', id: child }], true);

			expect(stageRefs('stage-aaa').map((ref) => ref.activityId)).toEqual([child]);
		});
	});

	describe('surveys', () => {
		beforeEach(() => {
			kit.seedStatement('sq1', { creatorId: 'bob', title: 'Head question' });
			kit.seedStatement('sq2', { creatorId: 'bob' });
			kit.seedSurvey('survey1', ['sq1', 'sq2'], 'Residents survey');
			kit.seedProcess([kit.makeStage('stage-mc', { tool: 'massConsensus' })]);
		});

		it('links by survey id: head question as activity, whole survey granted', async () => {
			const { activityIds } = await linkInto('stage-mc', [{ kind: 'survey', id: 'survey1' }]);

			expect(activityIds).toEqual(['sq1']);
			expect(stageRefs('stage-mc')[0]).toMatchObject({
				kind: 'survey',
				activityId: 'sq1',
				surveyId: 'survey1',
				statementId: 'sq1',
				questionIds: ['sq1', 'sq2'],
				title: 'Residents survey',
			});
			expect(kit.readLink('sq1')).toMatchObject({
				viaProcess: true,
				surveyId: 'survey1',
				surveyQuestionIds: ['sq1', 'sq2'],
			});
			expect(kit.readRole('alice', 'sq2')).toBe(Role.admin);
			expect(boardCount()).toBe(4);
		});

		it('skips the record for a survey the organization already holds', async () => {
			db.seed(Collections.organizationActivities, `${ORG}--sq1`, {
				activityId: `${ORG}--sq1`,
				organizationId: ORG,
				statementId: 'sq1',
				statementTitle: 'Head question',
				addedBy: 'alice',
				addedAt: 1,
				lastUpdate: 1,
				grantedTo: [],
				surveyId: 'survey1',
			});

			await linkInto('stage-mc', [{ kind: 'survey', id: 'survey1' }]);

			expect(kit.readLink('sq1')).not.toHaveProperty('viaProcess');
		});

		it('refuses a survey from a stranger', async () => {
			kit.seedStatement('xq1', { creatorId: 'nobody' });
			kit.seedSurvey('survey-x', ['xq1']);

			await expectHttpsError(
				linkInto('stage-mc', [{ kind: 'survey', id: 'survey-x' }]),
				'permission-denied',
			);
			expect(stageRefs('stage-mc')).toHaveLength(0);
		});
	});

	describe('Tables and Class: reference only', () => {
		it('links a registration its caller hosts, with no record and no grant', async () => {
			kit.seedTable('t1', 'alice', 'Korazim tables');
			kit.seedProcess([kit.makeStage('stage-t', { tool: 'tables' })]);

			await linkInto('stage-t', [{ kind: 'tableAssignment', id: 't1' }]);

			expect(stageRefs('stage-t')[0]).toMatchObject({
				kind: 'tableAssignment',
				activityId: 't1',
				tableAssignmentId: 't1',
				title: 'Korazim tables',
			});
			expect(db.store.get(Collections.organizationActivities)?.size ?? 0).toBe(0);
			expect(db.store.get(Collections.statementsSubscribe)?.size ?? 0).toBe(0);
		});

		it('links a registration hosted by another org admin, refuses a foreign host', async () => {
			kit.seedTable('t-bob', 'bob');
			kit.seedTable('t-foreign', 'someone-else');
			kit.seedProcess([kit.makeStage('stage-t', { tool: 'tables' })]);

			await linkInto('stage-t', [{ kind: 'tableAssignment', id: 't-bob' }]);
			await expectHttpsError(
				linkInto('stage-t', [{ kind: 'tableAssignment', id: 't-foreign' }]),
				'permission-denied',
			);

			expect(stageRefs('stage-t').map((ref) => ref.activityId)).toEqual(['t-bob']);
		});

		it('lets a system admin link a foreign registration', async () => {
			mockIsSystemAdmin.mockResolvedValue(true);
			kit.seedTable('t-foreign', 'someone-else');
			kit.seedProcess([kit.makeStage('stage-t', { tool: 'tables' })]);

			await linkInto('stage-t', [{ kind: 'tableAssignment', id: 't-foreign' }]);

			expect(stageRefs('stage-t')).toHaveLength(1);
		});

		it('links a lesson its teacher administers by reference only', async () => {
			kit.seedStatement('lesson1', { creatorId: 'alice', lessonPlan: true });
			kit.seedProcess([kit.makeStage('stage-c', { tool: 'class' })]);

			await linkInto('stage-c', [{ kind: 'statement', id: 'lesson1' }]);

			expect(stageRefs('stage-c')).toHaveLength(1);
			expect(kit.readLink('lesson1')).toBeUndefined();
			expect(kit.readRole('bob', 'lesson1')).toBeUndefined();
			expect(boardCount()).toBe(4);
		});

		it('refuses a lesson whose teacher the caller is not', async () => {
			// Created by an org admin (so it passes the trust test) but alice is not its teacher.
			kit.seedStatement('lesson2', { creatorId: 'bob', lessonPlan: true });
			kit.seedProcess([kit.makeStage('stage-c', { tool: 'class' })]);

			let caught: { code?: string; details?: unknown } | undefined;
			try {
				await linkInto('stage-c', [{ kind: 'statement', id: 'lesson2' }]);
			} catch (error) {
				caught = error as { code?: string; details?: unknown };
			}

			expect(caught?.code).toBe('permission-denied');
			expect(caught?.details).toMatchObject({ reason: 'not-teacher' });
			expect(stageRefs('stage-c')).toHaveLength(0);
		});

		it('lets the lesson teacher link it when the teacher is a subscribed admin', async () => {
			kit.seedStatement('lesson3', { creatorId: 'bob', lessonPlan: true });
			kit.seedSubscription('alice', 'lesson3', Role.admin);
			kit.seedProcess([kit.makeStage('stage-c', { tool: 'class' })]);

			await linkInto('stage-c', [{ kind: 'statement', id: 'lesson3' }]);

			expect(stageRefs('stage-c')).toHaveLength(1);
		});
	});

	describe('Sign documents', () => {
		it('links a document statement and an option flagged isDocument, not a plain option', async () => {
			kit.seedStatement('doc1', { creatorId: 'bob', statementType: 'document' });
			kit.seedStatement('doc2', { creatorId: 'bob', statementType: 'option', isDocument: true });
			kit.seedStatement('opt1', { creatorId: 'bob', statementType: 'option' });
			kit.seedProcess([kit.makeStage('stage-s', { tool: 'sign' })]);

			await linkInto('stage-s', [
				{ kind: 'statement', id: 'doc1' },
				{ kind: 'statement', id: 'doc2' },
			]);
			await expectHttpsError(
				linkInto('stage-s', [{ kind: 'statement', id: 'opt1' }]),
				'permission-denied',
			);

			expect(stageRefs('stage-s').map((ref) => ref.activityId)).toEqual(['doc1', 'doc2']);
		});
	});

	describe('legacy processes', () => {
		it('materializes the derived stages on the first link', async () => {
			db.reset();
			kit.seedOrgWithCast();
			kit.seedOrg(ORG, 1);
			const [first, second] = kit.seedOwnedTop(2);
			kit.seedStatement('q9', { creatorId: 'bob' });

			await linkInto(`s_${second}`, [{ kind: 'statement', id: 'q9' }]);

			const process = kit.readProcess();
			expect(process.stages.map((stage) => stage.stageId)).toEqual([`s_${first}`, `s_${second}`]);
			expect(process.activityIds).toEqual([first, second, 'q9']);
		});
	});

	it('refuses an unknown stage', async () => {
		kit.seedProcess([]);
		kit.seedStatement('q1', { creatorId: 'bob' });

		await expectHttpsError(linkInto('stage-nope', [{ kind: 'statement', id: 'q1' }]), 'not-found');
	});

	it('is closed to a viewer, a stranger and a signed-out caller', async () => {
		kit.seedProcess([kit.makeStage('stage-aaa', { tool: 'main' })]);
		kit.seedStatement('q1', { creatorId: 'bob' });
		const body = {
			organizationId: ORG,
			processId: TOP,
			stageId: 'stage-aaa',
			refs: [{ kind: 'statement', id: 'q1' }],
		};

		await expectHttpsError(link(call(body, viewer)), 'permission-denied');
		await expectHttpsError(link(call(body, stranger)), 'permission-denied');
		await expectHttpsError(link(call(body, null)), 'unauthenticated');
		expect(kit.readLink('q1')).toBeUndefined();
	});

	it('refuses an empty or oversized refs list', async () => {
		kit.seedProcess([kit.makeStage('stage-aaa', { tool: 'main' })]);

		await expectHttpsError(linkInto('stage-aaa', []), 'invalid-argument');
		await expectHttpsError(
			linkInto(
				'stage-aaa',
				Array.from({ length: 41 }, (_, index) => ({ kind: 'statement', id: `x${index}` })),
			),
			'invalid-argument',
		);
	});
});
