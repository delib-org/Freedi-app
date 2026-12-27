import { callLLM } from '../../../config/openai-chat';
import { checkLanguage } from '../../../fn_profanityChecker';
import { needsStage } from '../fn_classNeedsStage';
import { runOwedWork } from '../engine/work';
import { GroupsWorld, membersOf, tableOf } from './groupsWorld';
import { MAIN, T0, TEACHER } from './needsWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));
jest.mock('../../../fn_profanityChecker', () => ({ checkLanguage: jest.fn() }));
jest.mock('../../../config/openai-chat', () => ({ callLLM: jest.fn() }));

const answers = (...yes: string[]): string =>
	JSON.stringify(Object.fromEntries(['n1', 'n2', 'n3', 'n4'].map((k) => [k, yes.includes(k)])));

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(checkLanguage).mockResolvedValue('clean');
	jest.mocked(callLLM).mockResolvedValue(answers('n1'));
});

/** Every group sent "Plan n"; the class is still writing. */
async function sent(groups: number): Promise<GroupsWorld> {
	const world = new GroupsWorld(groups);
	world.enter('groupProposal', 1, T0);
	for (let n = 1; n <= groups; n++) await world.sends(n, `Plan ${n}`);

	return world;
}

async function comparing(groups: number): Promise<GroupsWorld> {
	const world = await sent(groups);
	await world.go('compare');

	return world;
}

const keysOf = (world: GroupsWorld, uid: string): string[] =>
	world.set(uid)?.dealt.map(({ key }) => key) ?? [];

/** Who has proposal n puts it under every need; the others place nothing. */
function chooses(world: GroupsWorld, n: number): void {
	const key = world.keyOf(n);
	for (const { uid, dealt, rows } of world.sets()) {
		if (!dealt.some((one) => one.key === key)) continue;
		world.places(uid, Object.fromEntries(rows.map((needId) => [needId, key])));
	}
}

describe('dealing', () => {
	it.each([
		[3, 2],
		[4, 3],
		[10, 3],
	])('with %i groups each student gets %i proposals of other groups', async (groups, dealt) => {
		const world = await comparing(groups);
		expect(world.at()).toBe('compare.place');
		expect(world.sets()).toHaveLength(groups * 3);
		for (let n = 1; n <= groups; n++) {
			for (const uid of membersOf(n)) {
				const keys = keysOf(world, uid);
				expect(new Set(keys).size).toBe(dealt);
				expect(keys).not.toContain(world.keyOf(n));
			}
		}
	});

	it('tells a phone nothing of who wrote what it got', async () => {
		const world = await comparing(4);
		const { dealt } = world.set('g1a') ?? { dealt: [] };
		for (const one of dealt) expect(Object.keys(one).sort()).toEqual(['body', 'key']);
		expect(JSON.stringify(dealt)).not.toContain(MAIN);
		expect(JSON.stringify(world.game())).not.toContain(dealt[0].key);
	});

	it('with one proposal nobody compares: the class stands until the teacher goes on', async () => {
		const world = await sent(1);
		world.enter('groupProposal', 1, T0);
		await world.teacher({ action: 'stopClock' });
		expect(await world.go('compare')).toEqual({ ok: false, reason: 'too-few-proposals' });

		world.enter('compare', 0, T0);
		await runOwedWork(world.firestore, world.game(), { now: () => T0 });
		expect(world.at()).toBe('compare.dealing');
		expect(world.game().work?.status).toBe('failed');
		expect(await world.go('results')).toMatchObject({ ok: true });
		expect(world.game().results).toMatchObject({ basis: 'none', winnerIds: [] });
	});

	it('two proposals are enough: each student compares the other group’s', async () => {
		const world = await comparing(2);
		for (const [mine, other] of [
			[1, 2],
			[2, 1],
		]) {
			for (const uid of membersOf(mine)) expect(keysOf(world, uid)).toEqual([world.keyOf(other)]);
		}
	});

	it('counts an unsent draft that will be taken when it asks if there is enough', async () => {
		const world = await sent(1);
		world.enter('groupProposal', 1, T0);
		world.fake.seed(`classTables/${tableOf(2)}`, {
			tableId: tableOf(2),
			mainId: MAIN,
			n: 2,
			memberUids: membersOf(2),
		});
		world.drafts(2, { form: 'text', text: 'A draft' });
		expect(await world.go('compare')).toMatchObject({ ok: true });
		expect(world.finals().proposals).toHaveLength(2);
	});

	it('gives the student’s own picks as rows, filled with what the class picked most', async () => {
		const world = await sent(4);
		world.picks('g1a', ['n4']);
		for (const uid of membersOf(2)) world.picks(uid, ['n2', 'n3', 'n1']);
		await world.go('compare');
		expect(world.set('g1a')?.rows).toEqual(['n4', 'n2', 'n3']);
		expect(world.set('g2a')?.rows).toEqual(['n2', 'n3', 'n1']);
	});

	it('leaves out a hidden proposal', async () => {
		const world = await sent(4);
		await world.teacher({ action: 'hideProposal', tableId: tableOf(2), hidden: true });
		await world.go('compare');
		expect(world.finals().proposals.map(({ tableId }) => tableId)).not.toContain(tableOf(2));
		expect(world.sets()).toHaveLength(12);
	});

	it('deals a latecomer in, who then has a group', async () => {
		const world = await comparing(4);
		world.join('late');
		await world.student('late', { action: 'lateJoin', side: 20, ranked: ['n3', 'n2', 'n1'] });
		const set = world.set('late');
		expect(set?.rows).toEqual(['n3', 'n2', 'n1']);
		expect(set?.dealt).toHaveLength(3);
		const seat = Number(set?.tableIdAtDeal.split('--')[1]);
		expect(keysOf(world, 'late')).not.toContain(world.keyOf(seat));
	});

	it('gives a student who changes groups another proposal in place of their new group’s', async () => {
		const world = await comparing(5);
		const uid = 'g1a';
		const before = world.set(uid);
		const own = before?.dealt[0].key ?? '';
		const other = before?.dealt[1].key ?? '';
		const target = [2, 3, 4, 5].find((n) => world.keyOf(n) === own) ?? 0;
		world.places(uid, { n1: own, n2: other });
		await world.teacher({ action: 'moveStudent', uid, toTableId: tableOf(target) });
		const after = world.set(uid);
		expect(after?.tableIdAtDeal).toBe(tableOf(target));
		expect(keysOf(world, uid)).toHaveLength(before?.dealt.length ?? 0);
		expect(keysOf(world, uid)).not.toContain(own);
		expect(after?.placements).toEqual({ n2: other });
	});

	it('does the same for one who changed groups while the class was at another step', async () => {
		const world = await comparing(5);
		const uid = 'g1a';
		const own = keysOf(world, uid)[0];
		const target = [2, 3, 4, 5].find((n) => world.keyOf(n) === own) ?? 0;
		await world.go('groupProposal', T0 + 1);
		await world.teacher({ action: 'moveStudent', uid, toTableId: tableOf(target) });
		await world.go('compare', T0 + 2);
		expect(keysOf(world, uid)).not.toContain(own);
	});

	it('hides a proposal in the middle: another takes its place and nothing placed on it counts', async () => {
		const world = await comparing(5);
		const key = world.keyOf(2);
		chooses(world, 2);
		await world.teacher({ action: 'hideProposal', tableId: tableOf(2), hidden: true });
		for (const { dealt, placements, uid } of world.sets()) {
			expect(new Set(dealt.map((one) => one.key)).size).toBe(3);
			expect(dealt.map((one) => one.key)).not.toContain(key);
			expect(Object.values(placements ?? {})).not.toContain(key);
			expect(keysOf(world, uid)).toHaveLength(3);
		}
	});
});

describe('back and forth', () => {
	it('keeps the placements while no group sent anew', async () => {
		const world = await comparing(4);
		chooses(world, 1);
		const before = world.sets();
		await world.go('groupProposal');
		await world.go('compare');
		expect(world.sets()).toEqual(before);
	});

	it('starts over for everyone once a group sent a new version', async () => {
		const world = await comparing(4);
		chooses(world, 1);
		await world.go('groupProposal');
		await world.sends(3, 'A better plan 3');
		await world.go('compare');
		expect(world.sets().every(({ placements }) => placements === undefined)).toBe(true);
		expect(world.finals().proposals.find((one) => one.tableId === tableOf(3))?.version).toBe(2);
	});

	it('drops the placement under a need the student no longer picks', async () => {
		const world = await sent(4);
		for (const n of [1, 2, 3, 4]) world.picks(`g${n}a`, ['n1', 'n2', 'n3']);
		await world.go('compare');
		const [first] = keysOf(world, 'g1a');
		world.places('g1a', { n1: first, n2: first, n3: first });
		world.picks('g1a', ['n1', 'n2', 'n4']);
		await world.go('compare', T0 + 1);
		expect(world.set('g1a')).toMatchObject({
			rows: ['n1', 'n2', 'n4'],
			placements: { n1: first, n2: first },
		});
	});

	it('refuses the results when what was compared is not what the groups sent', async () => {
		const world = await comparing(4);
		await world.go('groupProposal');
		await world.sends(3, 'A better plan 3');
		expect(await world.go('results')).toEqual({ ok: false, reason: 'no-comparison' });
	});
});

describe('the results', () => {
	it('are the class’s choice, while the goal is what the best proposal answers', async () => {
		const world = await comparing(4);
		for (const uid of membersOf(1)) world.picks(uid, ['n1', 'n2', 'n3']);
		chooses(world, 3);
		await world.go('results', T0 + 50);
		const { results, needs } = world.game();
		expect(world.at()).toBe('results.talk');
		expect(results).toMatchObject({
			basis: 'comparison',
			winnerIds: [tableOf(3)],
			winners: [
				{ tableId: tableOf(3), body: world.proposal(3)?.sent?.body, answered: expect.any(Array) },
			],
			computedAt: T0 + 50,
		});
		expect(results?.order).toHaveLength(4);
		expect(results?.champions.n1).toEqual([tableOf(3)]);
		expect(results?.goal.best).toBeCloseTo(2 / 4.5);
		expect(needs[0].points).toBe(6);
	});

	it('say which needs the winner answers, and nothing of that about the other groups', async () => {
		const world = await comparing(4);
		chooses(world, 3);
		await world.go('results');
		const { results, needs, needsVersion } = world.game();
		const coverage = world.proposal(3)?.check?.coverage ?? {};
		expect(world.proposal(3)?.check?.needsVersion).toBe(needsVersion);
		expect(results?.winners?.map(({ tableId }) => tableId)).toEqual([tableOf(3)]);
		expect(results?.winners?.[0].answered).toEqual(
			needs.map(({ needId }) => needId).filter((needId) => (coverage[needId] ?? 0) > 0),
		);
		expect(JSON.stringify(results).match(/"answered"/g)).toHaveLength(1);
		expect(JSON.stringify(results)).not.toContain('coverage');
	});

	it('leave the game when the class goes back, and are counted anew after', async () => {
		const world = await comparing(4);
		chooses(world, 3);
		await world.go('results');
		await world.go('compare');
		expect(world.game().results).toBeUndefined();
		for (const { uid } of world.sets()) world.places(uid, {});
		chooses(world, 1);
		await world.go('results');
		expect(world.game().results?.winnerIds).toEqual([tableOf(1)]);
	});

	it('change when the teacher hides the winner, and again when she shows it', async () => {
		const world = await comparing(5);
		chooses(world, 3);
		await world.go('results');
		const hide = (hidden: boolean) =>
			world.teacher({ action: 'hideProposal', tableId: tableOf(3), hidden });
		await hide(true);
		expect(world.game().results?.order.map(({ tableId }) => tableId)).not.toContain(tableOf(3));
		expect(world.game().results?.winners?.map(({ tableId }) => tableId)).not.toContain(tableOf(3));
		await hide(false);
		expect(world.game().results?.winnerIds).toEqual([tableOf(3)]);
	});

	it('hold no name and no uid, and no text but the winner’s', async () => {
		const world = await comparing(4);
		chooses(world, 3);
		await world.go('results');
		const doc = JSON.stringify(world.game());
		expect(doc).not.toMatch(/g\d[abc]/);
		expect(doc.match(/Plan \d/g)).toEqual(['Plan 3']);
	});
});

it('the stage counts who compares and who is done, and nothing else', async () => {
	const world = await comparing(4);
	const [first] = keysOf(world, 'g1a');
	world.places('g1a', { n1: first, n2: first, n3: first });
	world.places('g1b', { n1: first });
	expect(await needsStage(world.firestore, TEACHER, { mainId: MAIN })).toEqual({
		seq: world.game().seq,
		picked: 0,
		picking: 0,
		comparing: { dealt: 12, done: 1, waitingUids: expect.any(Array) },
	});
	const { comparing: counted } = await needsStage(world.firestore, TEACHER, { mainId: MAIN });
	expect(counted?.waitingUids).toHaveLength(11);
	expect(counted?.waitingUids).not.toContain('g1a');
	// A student who placed only some of their needs is still waited for.
	expect(counted?.waitingUids).toContain('g1b');
});

it('the stage still waits for a seated student who got no proposals', async () => {
	const world = await comparing(4);
	const table = `classTables/${tableOf(1)}`;
	world.fake.seed(table, { ...world.fake.read(table), memberUids: [...membersOf(1), 'newcomer'] });
	const { comparing: counted } = await needsStage(world.firestore, TEACHER, { mainId: MAIN });
	expect(counted).toMatchObject({ dealt: 12, done: 0 });
	expect(counted?.waitingUids).toContain('newcomer');
});
