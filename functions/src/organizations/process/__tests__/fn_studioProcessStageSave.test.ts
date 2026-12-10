import { asHandler, expectHttpsError, fakeDbFrom } from '../../__tests__/testUtils';
import { ORG, TOP, alice, call, makeKit, stranger, viewer } from './processTestKit';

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
import { fn_studioProcessStageSave } from '../fn_studioProcessStageSave';

const db = fakeDbFrom(dbModule);
const kit = makeKit(db);
const save = asHandler<Record<string, unknown>, { stageId: string; version: number }>(
	fn_studioProcessStageSave,
);

function saveStage(
	stageId: string,
	stage: Record<string, unknown>,
	extra: Record<string, unknown> = {},
) {
	return save(call({ organizationId: ORG, processId: TOP, stageId, stage, ...extra }));
}

beforeEach(() => {
	db.reset();
	kit.seedOrgWithCast();
	kit.seedOwnedTop(0);
	kit.seedProcess([]);
});

describe('fn_studioProcessStageSave', () => {
	it('creates a stage with the fields given and bumps the version', async () => {
		const result = await saveStage('stage-one', {
			name: ' Collect ideas ',
			tool: 'massConsensus',
			purpose: 'collect',
			audience: 'Residents',
		});

		expect(result).toEqual({ stageId: 'stage-one', version: 2 });
		const [stage] = kit.readProcess().stages;
		expect(stage).toMatchObject({
			stageId: 'stage-one',
			name: 'Collect ideas',
			tool: 'massConsensus',
			purpose: 'collect',
			audience: 'Residents',
			state: 'planned',
			activities: [],
		});
	});

	it('requires a name and a tool on a new stage, and a well-formed client id', async () => {
		await expectHttpsError(saveStage('stage-one', { tool: 'sign' }), 'invalid-argument');
		await expectHttpsError(saveStage('stage-one', { name: 'x' }), 'invalid-argument');
		await expectHttpsError(saveStage('a', { name: 'x', tool: 'sign' }), 'invalid-argument');
		await expectHttpsError(
			saveStage('has space!', { name: 'x', tool: 'sign' }),
			'invalid-argument',
		);
		expect(kit.readProcess().stages).toHaveLength(0);
	});

	it('leaves absent fields alone and clears null fields', async () => {
		await saveStage('stage-one', {
			name: 'A',
			tool: 'sign',
			purpose: 'draft',
			audience: 'Team',
			learned: 'x',
		});

		await saveStage('stage-one', { name: 'B', audience: null, learned: null });

		const [stage] = kit.readProcess().stages;
		expect(stage.name).toBe('B');
		expect(stage.purpose).toBe('draft');
		expect(stage.audience).toBeUndefined();
		expect(stage.learned).toBeUndefined();
	});

	it('treats null as absent for the required fields', async () => {
		await saveStage('stage-one', { name: 'A', tool: 'sign' });

		await saveStage('stage-one', { name: null, tool: null, state: null, purpose: 'decide' });

		const [stage] = kit.readProcess().stages;
		expect(stage).toMatchObject({ name: 'A', tool: 'sign', state: 'planned', purpose: 'decide' });
	});

	it('is idempotent: the same save twice leaves one stage', async () => {
		await saveStage('stage-one', { name: 'A', tool: 'sign' });
		await saveStage('stage-one', { name: 'A', tool: 'sign' });

		expect(kit.readProcess().stages).toHaveLength(1);
	});

	it('defaults new stages to closed in an already-happened process', async () => {
		kit.seedProcess([], { alreadyHappened: true });

		await saveStage('stage-one', { name: 'A', tool: 'sign' });

		expect(kit.readProcess().stages[0].state).toBe('closed');
	});

	it('moves a planning process to running when a stage is opened', async () => {
		await saveStage('stage-one', { name: 'A', tool: 'sign' });
		expect(kit.readProcess().status).toBe('planning');

		await saveStage('stage-one', { state: 'open' });

		expect(kit.readProcess().status).toBe('running');
	});

	it('inserts at a position and moves an existing stage', async () => {
		await saveStage('stage-aaa', { name: 'A', tool: 'sign' });
		await saveStage('stage-bbb', { name: 'B', tool: 'sign' });
		await saveStage('stage-ccc', { name: 'C', tool: 'sign' }, { position: 0 });
		expect(kit.readProcess().stages.map((stage) => stage.stageId)).toEqual([
			'stage-ccc',
			'stage-aaa',
			'stage-bbb',
		]);

		await saveStage('stage-bbb', {}, { position: 0 });

		expect(kit.readProcess().stages.map((stage) => stage.stageId)).toEqual([
			'stage-bbb',
			'stage-ccc',
			'stage-aaa',
		]);
	});

	describe('tools', () => {
		const joinRef = {
			kind: 'statement',
			activityId: 'j1',
			statementId: 'j1',
			title: 'J',
			addedBy: 'alice',
			addedAt: 1,
			tool: 'join',
		};

		it('creates a stage with several tools and keeps tool = tools[0]', async () => {
			await saveStage('stage-one', { name: 'A', tools: ['tables', 'join'] });

			expect(kit.readProcess().stages[0]).toMatchObject({
				tool: 'tables',
				tools: ['tables', 'join'],
			});
		});

		it('maps the legacy `tool` onto `tools`', async () => {
			await saveStage('stage-one', { name: 'A', tool: 'sign' });

			expect(kit.readProcess().stages[0].tools).toEqual(['sign']);
		});

		it('refuses unticking a tool that still has activities, and allows an unused one', async () => {
			kit.seedProcess([
				kit.makeStage('stage-one', { tools: ['tables', 'join'], activities: [joinRef as never] }),
			]);

			await expectHttpsError(saveStage('stage-one', { tools: ['tables'] }), 'failed-precondition');
			await saveStage('stage-one', { tools: ['join'] });

			expect(kit.readProcess().stages[0].tools).toEqual(['join']);
		});
	});

	describe('tool', () => {
		const sign = {
			kind: 'statement',
			activityId: 'doc1',
			statementId: 'doc1',
			title: 'Doc',
			addedBy: 'alice',
			addedAt: 1,
		};

		it('may change while the stage has no activities', async () => {
			await saveStage('stage-one', { name: 'A', tool: 'join' });

			await saveStage('stage-one', { tool: 'class' });

			// A legacy single `tool` only adds; it never replaces.
			expect(kit.readProcess().stages[0].tools).toEqual(['join', 'class']);
		});

		it('never drops the tool of a held activity, and a legacy tool is added', async () => {
			kit.seedProcess([kit.makeStage('stage-one', { tool: 'sign', activities: [sign as never] })]);

			await saveStage('stage-one', { tool: 'join' });
			await saveStage('stage-one', { tool: 'sign', name: 'Renamed' });

			expect(kit.readProcess().stages[0]).toMatchObject({ name: 'Renamed' });
			expect(kit.readProcess().stages[0].tools).toEqual(['sign', 'join']);
		});

		it('a legacy {name, tool} patch never shrinks a multi-tool stage', async () => {
			kit.seedProcess([kit.makeStage('stage-one', { tools: ['tables', 'join'] })]);

			await saveStage('stage-one', { name: 'Renamed', tool: 'join' });

			expect(kit.readProcess().stages[0]).toMatchObject({
				name: 'Renamed',
				tools: ['tables', 'join'],
			});
		});

		it('a legacy tool the stage lacks is added', async () => {
			kit.seedProcess([kit.makeStage('stage-one', { tools: ['tables', 'join'] })]);

			await saveStage('stage-one', { tool: 'sign' });

			expect(kit.readProcess().stages[0].tools).toEqual(['tables', 'join', 'sign']);
		});
	});

	describe('sources', () => {
		beforeEach(() => {
			kit.seedProcess([kit.makeStage('stage-aaa'), kit.makeStage('stage-bbb')]);
		});

		it('accepts stages that exist in the process, without duplicates', async () => {
			await saveStage('stage-bbb', { sourceStageIds: ['stage-aaa', 'stage-aaa'] });

			expect(kit.readProcess().stages[1].sourceStageIds).toEqual(['stage-aaa']);
		});

		it('refuses a missing stage and the stage itself', async () => {
			await expectHttpsError(
				saveStage('stage-bbb', { sourceStageIds: ['nope-nope'] }),
				'invalid-argument',
			);
			await expectHttpsError(
				saveStage('stage-bbb', { sourceStageIds: ['stage-bbb'] }),
				'invalid-argument',
			);
			expect(kit.readProcess().stages[1].sourceStageIds).toEqual([]);
		});

		it('clears with null', async () => {
			await saveStage('stage-bbb', { sourceStageIds: ['stage-aaa'] });

			await saveStage('stage-bbb', { sourceStageIds: null });

			expect(kit.readProcess().stages[1].sourceStageIds).toEqual([]);
		});
	});

	describe('skip, dates and numbers', () => {
		it('drops the skip reason when the stage is no longer skipped', async () => {
			await saveStage('stage-one', {
				name: 'A',
				tool: 'sign',
				state: 'skipped',
				skipReason: 'No time',
			});
			expect(kit.readProcess().stages[0].skipReason).toBe('No time');

			await saveStage('stage-one', { state: 'planned' });

			expect(kit.readProcess().stages[0].skipReason).toBeUndefined();
		});

		it('refuses an end before the start', async () => {
			await expectHttpsError(
				saveStage('stage-one', { name: 'A', tool: 'sign', startsAt: 200, endsAt: 100 }),
				'invalid-argument',
			);
		});

		it('stores typed key numbers and refuses a duplicate id or a non-finite value', async () => {
			await saveStage('stage-one', {
				name: 'A',
				tool: 'outside',
				keyNumbers: [{ id: 'n1', caption: 'Came', value: 40 }],
			});
			expect(kit.readProcess().stages[0].keyNumbers).toEqual([
				{ id: 'n1', caption: 'Came', value: 40 },
			]);

			await expectHttpsError(
				saveStage('stage-one', {
					keyNumbers: [
						{ id: 'n1', caption: 'A', value: 1 },
						{ id: 'n1', caption: 'B', value: 2 },
					],
				}),
				'invalid-argument',
			);
			await expectHttpsError(
				saveStage('stage-one', { keyNumbers: [{ id: 'n2', caption: 'A', value: Number.NaN }] }),
				'invalid-argument',
			);
		});
	});

	describe('outside links', () => {
		const file = (path: string) => ({
			id: 'f1',
			kind: 'file',
			label: 'Minutes',
			url: 'https://storage.example.com/minutes.pdf',
			storagePath: path,
			addedBy: 'someone-else',
			addedAt: 5,
		});

		it('stores a link and stamps who added it, ignoring what the client claims', async () => {
			await saveStage('stage-one', {
				name: 'A',
				tool: 'outside',
				outsideLinks: [
					{
						id: 'l1',
						kind: 'link',
						label: 'Site',
						url: 'https://example.com',
						addedBy: 'forged',
						addedAt: 1,
					},
				],
			});

			const [link] = kit.readProcess().stages[0].outsideLinks;
			expect(link.addedBy).toBe('alice');
			expect(link.addedAt).toBeGreaterThan(1);
		});

		it('keeps who added a link that was already there', async () => {
			await saveStage('stage-one', {
				name: 'A',
				tool: 'outside',
				outsideLinks: [
					{
						id: 'l1',
						kind: 'link',
						label: 'Site',
						url: 'https://example.com',
						addedBy: 'x',
						addedAt: 1,
					},
				],
			});
			const first = kit.readProcess().stages[0].outsideLinks[0];

			await saveStage('stage-one', {
				outsideLinks: [
					{
						id: 'l1',
						kind: 'link',
						label: 'Renamed',
						url: 'https://example.com',
						addedBy: 'x',
						addedAt: 1,
					},
				],
			});

			expect(kit.readProcess().stages[0].outsideLinks[0]).toMatchObject({
				label: 'Renamed',
				addedBy: first.addedBy,
				addedAt: first.addedAt,
			});
		});

		it('refuses a javascript: or malformed address', async () => {
			for (const url of ['javascript:alert(1)', 'not a url', 'data:text/html,hi']) {
				await expectHttpsError(
					saveStage('stage-one', {
						name: 'A',
						tool: 'outside',
						outsideLinks: [{ id: 'l1', kind: 'link', label: 'Bad', url, addedBy: 'a', addedAt: 1 }],
					}),
					'invalid-argument',
				);
			}
		});

		it('accepts a file only under this process folder', async () => {
			await saveStage('stage-one', {
				name: 'A',
				tool: 'outside',
				outsideLinks: [file(`studioProcesses/${ORG}/${TOP}/minutes.pdf`)],
			});
			expect(kit.readProcess().stages[0].outsideLinks[0].storagePath).toBe(
				`studioProcesses/${ORG}/${TOP}/minutes.pdf`,
			);

			for (const path of [
				`studioProcesses/other/${TOP}/x.pdf`,
				`studioProcesses/${ORG}/${TOP}/../x.pdf`,
				'',
			]) {
				await expectHttpsError(
					saveStage('stage-one', { outsideLinks: [file(path)] }),
					'invalid-argument',
				);
			}
		});
	});

	describe('legacy materialization', () => {
		it('writes the derived stages on the first edit and keeps their s_ ids', async () => {
			db.reset();
			kit.seedOrgWithCast();
			const [first, second, third] = kit.seedOwnedTop(3);

			await saveStage('stage-new', { name: 'Mine', tool: 'sign' });

			const process = kit.readProcess();
			expect(process.stages.map((stage) => stage.stageId)).toEqual([
				`s_${first}`,
				`s_${second}`,
				`s_${third}`,
				'stage-new',
			]);
			expect(process.activityIds).toEqual([first, second, third]);
			expect(process.version).toBe(1);
			expect(process.name).toBe('Housing');
		});

		it('folds an unplaced child into a stored process on the next write', async () => {
			db.reset();
			kit.seedOrgWithCast();
			const [child] = kit.seedOwnedTop(1);
			kit.seedProcess([kit.makeStage('stage-aaa')]);

			await saveStage('stage-aaa', { name: 'Renamed' });

			expect(kit.readProcess().stages.map((stage) => stage.stageId)).toEqual([
				'stage-aaa',
				`s_${child}`,
			]);
		});

		it('edits a derived stage by its s_ id', async () => {
			db.reset();
			kit.seedOrgWithCast();
			const [child] = kit.seedOwnedTop(1);

			await saveStage(`s_${child}`, { purpose: 'draft', name: 'Our draft' });

			expect(kit.readProcess().stages[0]).toMatchObject({
				stageId: `s_${child}`,
				purpose: 'draft',
				name: 'Our draft',
			});
		});
	});

	it('refuses a process of another organization', async () => {
		kit.seedStatement('foreign-top', { organizationId: 'org-elsewhere' });

		await expectHttpsError(
			save(
				call({
					organizationId: ORG,
					processId: 'foreign-top',
					stageId: 'stage-one',
					stage: { name: 'A', tool: 'sign' },
				}),
			),
			'permission-denied',
		);
		await expectHttpsError(
			save(
				call({
					organizationId: ORG,
					processId: 'missing-id',
					stageId: 'stage-one',
					stage: { name: 'A', tool: 'sign' },
				}),
			),
			'not-found',
		);
	});

	it('is closed to a viewer, a stranger and a signed-out caller', async () => {
		const body = {
			organizationId: ORG,
			processId: TOP,
			stageId: 'stage-one',
			stage: { name: 'A', tool: 'sign' },
		};

		await expectHttpsError(save(call(body, viewer)), 'permission-denied');
		await expectHttpsError(save(call(body, stranger)), 'permission-denied');
		await expectHttpsError(save(call(body, null)), 'unauthenticated');
		expect(kit.readProcess().stages).toHaveLength(0);
	});

	it('refuses the 31st stage', async () => {
		kit.seedProcess(
			Array.from({ length: 30 }, (_, index) =>
				kit.makeStage(`stage-${String(index).padStart(3, '0')}`),
			),
		);

		await expectHttpsError(
			saveStage('stage-extra', { name: 'x', tool: 'sign' }),
			'resource-exhausted',
		);
	});

	it('refuses to store a document above the size ceiling', async () => {
		const note = 'x'.repeat(2000);
		const stages = Array.from({ length: 30 }, (_, index) =>
			kit.makeStage(`stage-${String(index).padStart(3, '0')}`, {
				processingNote: note,
				learned: 'y'.repeat(3000),
				outsideLinks: Array.from({ length: 20 }, (_, i) => ({
					id: `l${i}`,
					kind: 'link' as const,
					label: 'l'.repeat(140),
					url: `https://example.com/${'p'.repeat(1900)}`,
					addedBy: alice.uid,
					addedAt: 1,
				})),
			}),
		);
		kit.seedProcess(stages.slice(0, 29));

		await expectHttpsError(
			saveStage('stage-029', {
				name: 'last',
				tool: 'outside',
				outsideLinks: stages[29].outsideLinks,
			}),
			'resource-exhausted',
		);
	});
});
