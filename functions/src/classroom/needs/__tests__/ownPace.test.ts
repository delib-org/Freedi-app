import { groupPaceOf, textBody } from '@freedi/shared-types';
import type { ClassTable } from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { callLLM } from '../../../config/openai-chat';
import { GroupsWorld, membersOf, tableOf } from './groupsWorld';
import { T0 } from './needsWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));
jest.mock('../../../fn_profanityChecker', () => ({ checkLanguage: jest.fn() }));
jest.mock('../../../config/openai-chat', () => ({ callLLM: jest.fn() }));

/** Part indexes in the needs step (explain, round, write) and in the proposal step (round, write). */
const NEEDS_ROUND = 1;

type FloorAction = 'takeFloor' | 'endTurn' | 'skipTurn';

/** A class in the round of its group proposal. */
function inRound(stepKey = 'groupProposal', partIndex = 0): GroupsWorld {
	const world = new GroupsWorld(2);
	world.enter(stepKey, partIndex, T0);

	return world;
}

const press = (world: GroupsWorld, action: FloorAction, uid: string, now = T0, partIndex = 0) =>
	world.student(uid, { action, tableId: tableOf(1), partIndex }, now);

const table = (world: GroupsWorld): ClassTable =>
	world.fake.read(`classTables/${tableOf(1)}`) as unknown as ClassTable;

async function allSpeak(world: GroupsWorld, now = T0): Promise<void> {
	for (const uid of membersOf(1)) await press(world, 'skipTurn', uid, now);
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(checkLanguage).mockResolvedValue('clean');
	jest.mocked(callLLM).mockResolvedValue('{}');
});

describe('the floor of a group', () => {
	it('goes to one of two who press at once', async () => {
		const world = inRound();
		const answers = await Promise.all([
			press(world, 'takeFloor', 'g1a'),
			press(world, 'takeFloor', 'g1b'),
		]);
		expect(answers).toEqual([
			expect.objectContaining({ ok: true }),
			{ ok: false, reason: 'floor-taken' },
		]);
		expect(table(world).pace).toMatchObject({ speakerUid: 'g1a', visit: T0, fromMs: T0 });
	});

	it('is freed by the speaker, and a second press writes nothing', async () => {
		const world = inRound();
		await press(world, 'takeFloor', 'g1a');
		await press(world, 'endTurn', 'g1a', T0 + 5_000);
		const after = table(world);
		expect(after.pace).toMatchObject({ spokenUids: ['g1a'] });
		expect(after.pace?.speakerUid).toBeUndefined();
		expect(await press(world, 'endTurn', 'g1a', T0 + 6_000)).toMatchObject({ ok: true });
		expect(table(world)).toEqual(after);
	});

	it('is for the members of the group only', async () => {
		const world = inRound();
		await expect(press(world, 'takeFloor', 'g2a')).rejects.toThrow();
		expect(table(world).pace).toBeUndefined();
	});

	it('does not exist in a game without its own pace', async () => {
		const world = inRound();
		const { plan } = world.game();
		world.setGame({ plan: { ...plan, rules: { ...plan.rules, ownPace: undefined } } });
		expect(await press(world, 'takeFloor', 'g1a')).toEqual({ ok: false, reason: 'not-now' });
	});
});

describe('a group that is ahead of the class', () => {
	it('takes the pen, saves and sends while the class is still in the round', async () => {
		const world = inRound();
		await allSpeak(world);
		expect(world.at()).toBe('groupProposal.round');
		await world.student('g1a', { action: 'claimPen', tableId: tableOf(1) }, T0 + 1_000);
		expect(table(world)).toMatchObject({ writerUid: 'g1a', writerFromMs: T0 + 1_000 });
		world.drafts(1, textBody('A plan for all'));
		expect(await world.sends(1, 'A plan for all', T0 + 2_000)).toMatchObject({ ok: true });
	});

	it('keeps its pen time when the class catches up', async () => {
		const world = inRound();
		await allSpeak(world);
		await world.student('g1a', { action: 'claimPen', tableId: tableOf(1) }, T0);
		world.enter('groupProposal', 1, T0 + 60_000);
		expect(world.game().stepEnteredAt).toBe(T0);
		const pass = () =>
			world.student('g1b', { action: 'passPen', tableId: tableOf(1) }, T0 + 89_000);
		await pass();
		expect(table(world).writerUid).toBe('g1a');
		await world.student('g1b', { action: 'passPen', tableId: tableOf(1) }, T0 + 90_000);
		expect(table(world).writerUid).toBe('g1b');
	});

	it('writes its need in the needs round', async () => {
		const world = inRound('needs', NEEDS_ROUND);
		for (const uid of membersOf(1)) await press(world, 'skipTurn', uid, T0, NEEDS_ROUND);
		expect(
			await world.student('g1a', { action: 'sendNeed', text: 'That all take part' }),
		).toMatchObject({ ok: true });
	});

	it('is void after the class goes to the step again', async () => {
		const world = inRound();
		await allSpeak(world);
		world.enter('needs', NEEDS_ROUND, T0 + 1_000);
		world.enter('groupProposal', 0, T0 + 2_000);
		expect(await press(world, 'takeFloor', 'g1a', T0 + 3_000)).toMatchObject({ ok: true });
		expect(table(world).pace).toMatchObject({ visit: T0 + 2_000, spokenUids: [] });
	});
});

describe('the time the clock stood', () => {
	it('is added up over stops, runs and moves', async () => {
		const world = inRound();
		await world.teacher({ action: 'stopClock' }, T0 + 1_000);
		await world.teacher({ action: 'runClock' }, T0 + 11_000);
		expect(world.game().stoppedMs).toBe(10_000);
		await world.teacher({ action: 'stopClock' }, T0 + 20_000);
		await world.go('needs', T0 + 25_000);
		expect(world.game().stoppedMs).toBe(15_000);
		expect(world.game().stepEnteredAt).toBe(T0 + 25_000);
	});

	it('keeps the running turn', async () => {
		const world = inRound();
		await press(world, 'takeFloor', 'g1a');
		await world.teacher({ action: 'stopClock' }, T0 + 1_000);
		await world.teacher({ action: 'runClock' }, T0 + 600_000);
		expect(await press(world, 'takeFloor', 'g1b', T0 + 600_000)).toEqual({
			ok: false,
			reason: 'floor-taken',
		});
	});
});

describe('a student the teacher moves', () => {
	it('leaves the turns, and a speaker frees the floor', async () => {
		const world = inRound();
		await press(world, 'skipTurn', 'g1a');
		await press(world, 'takeFloor', 'g1b');
		await world.teacher({ action: 'moveStudent', uid: 'g1b', toTableId: tableOf(2) });
		expect(table(world).pace).toMatchObject({ spokenUids: ['g1a'] });
		expect(table(world).pace?.speakerUid).toBeUndefined();
	});

	it('does not pull a group back from writing', async () => {
		const world = inRound();
		await allSpeak(world);
		await world.teacher({ action: 'moveStudent', uid: 'g2a', toTableId: tableOf(1) });
		expect(table(world).pace?.spokenUids).toContain('g2a');
	});
});

describe('a group that writes, after the teacher changes it', () => {
	const move = (world: GroupsWorld, uid: string, to: number, now = T0) =>
		world.teacher({ action: 'moveStudent', uid, toTableId: tableOf(to) }, now);
	const partOf = (world: GroupsWorld, now: number): number =>
		groupPaceOf(world.game(), table(world), now).partIndex;

	it('stays writing when a student joins one left alone', async () => {
		const world = inRound();
		await move(world, 'g1c', 2);
		await press(world, 'takeFloor', 'g1b');
		await move(world, 'g1b', 2);
		expect(partOf(world, T0)).toBe(1);
		await move(world, 'g2a', 1);
		expect(partOf(world, T0)).toBe(1);
	});

	it('stays writing when a member leaves after the last turn ran out', async () => {
		const world = inRound();
		const { plan } = world.game();
		const steps = plan.steps.map((step) => ({
			...step,
			parts: step.parts.map((part) => (part.key === 'round' ? { ...part, seconds: 120 } : part)),
		}));
		world.setGame({ plan: { ...plan, steps, rules: { ...plan.rules, speakSeconds: 60 } } });
		await press(world, 'takeFloor', 'g1a');
		await press(world, 'skipTurn', 'g1b');
		await press(world, 'skipTurn', 'g1c');
		expect(partOf(world, T0 + 50_000)).toBe(1);
		await move(world, 'g1c', 2, T0 + 50_000);
		expect(partOf(world, T0 + 50_000)).toBe(1);
	});
});

describe('the question rounds', () => {
	it('start a group’s talk as soon as it chose', async () => {
		const world = inRound();
		world.setGame({
			guiding: {
				questions: [
					{ key: 'k1', text: 'Why?' },
					{ key: 'k2', text: 'How?' },
				],
				allowOwn: true,
				visit: 1,
			},
		});
		const { plan } = world.game();
		const guidingStep = {
			key: 'guiding',
			type: 'guiding',
			parts: [
				{ key: 'ask', seconds: 30 },
				{ key: 'round', seconds: 120 },
			],
		};
		world.setGame({ plan: { ...plan, steps: [...plan.steps, guidingStep] } });
		world.enter('guiding', 0, T0);
		const choose = (key: string) =>
			world.student('g1a', {
				action: 'chooseQuestion',
				tableId: tableOf(1),
				round: 0,
				key,
			});
		expect(await choose('k1')).toMatchObject({ ok: true });
		// A second tap of the same question succeeds; another question comes too late.
		expect(await choose('k1')).toMatchObject({ ok: true });
		expect(await choose('k2')).toEqual({ ok: false, reason: 'question-taken' });
		expect(await press(world, 'takeFloor', 'g1b', T0 + 1_000, 1)).toMatchObject({ ok: true });
	});
});
