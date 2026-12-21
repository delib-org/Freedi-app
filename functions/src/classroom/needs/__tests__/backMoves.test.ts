import { classSideId } from '@freedi/shared-types';
import type { ClassNeedChoice } from '@freedi/shared-types';
import { callLLM } from '../../../config/openai-chat';
import { checkLanguage } from '../../../fn_profanityChecker';
import { mixNeeds } from '../ai/mixNeeds';
import { GroupsWorld, membersOf, tableOf } from './groupsWorld';
import { MAIN, T0 } from './needsWorld';

/**
 * The table of docs/ia/join-class-needs-game.md 6.5: what is kept, what opens again and what
 * starts over when the teacher takes the class back from its results.
 */

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));
jest.mock('../../../config/openai-chat', () => ({ callLLM: jest.fn() }));
jest.mock('../../../fn_profanityChecker', () => ({ checkLanguage: jest.fn() }));
jest.mock('../engine/pause', () => ({ pause: jest.fn(async () => undefined) }));
jest.mock('../ai/mixNeeds', () => ({ mixNeeds: jest.fn() }));

const LATER = T0 + 60_000;
const RANKED = ['n1', 'n2', 'n3'];

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(checkLanguage).mockResolvedValue('clean');
	jest
		.mocked(callLLM)
		.mockResolvedValue(JSON.stringify({ n1: true, n2: true, n3: false, n4: false }));
	jest.mocked(mixNeeds).mockImplementation((async ({
		rawNeeds,
	}: {
		rawNeeds: { rawId: string }[];
	}) => ({
		ok: true,
		needs: rawNeeds.map(({ rawId }, i) => ({ text: `New ${i + 1}`, rawIds: [rawId] })),
		unassignedRawIds: [],
		log: { call: 'mixNeeds', model: 'm', attempts: [], totalMs: 1 },
	})) as never);
});

/** Everything the class made, by collection; the game doc is looked at on its own. */
const MADE = [
	'classRawNeeds',
	'classNeedChoices',
	'classGroupProposals',
	'classComparisons',
	'classTables',
	'classSides',
	'statementsSubscribe',
] as const;

const madeBy = (world: GroupsWorld): Record<string, unknown> =>
	Object.fromEntries(MADE.map((name) => [name, structuredClone(world.fake.list(name)) as unknown]));

const choiceOf = (world: GroupsWorld, uid: string): ClassNeedChoice =>
	world.fake.read(`classNeedChoices/${MAIN}--${uid}`) as unknown as ClassNeedChoice;

/** Four groups that played to the results: a need, a side, a pick and a placement each. */
async function played(): Promise<GroupsWorld> {
	const world = new GroupsWorld(4);
	for (const n of [1, 2, 3, 4]) {
		for (const uid of membersOf(n)) {
			world.fake.seed(`classSides/${classSideId(MAIN, uid)}`, {
				userId: uid,
				mainId: MAIN,
				side: 0,
				camp: 'a',
				lastUpdate: T0,
			});
			world.fake.seed(`classRawNeeds/${MAIN}--${uid}`, {
				mainId: MAIN,
				uid,
				tableId: tableOf(n),
				text: `Need of ${uid}`,
				sentAt: T0,
				needsVersion: 1,
			});
			world.picks(uid, RANKED);
		}
	}
	world.enter('groupProposal', 1, T0);
	for (const n of [1, 2, 3, 4]) await world.sends(n, `Plan ${n}`);
	await world.go('compare');
	for (const { uid, dealt, rows } of world.sets()) {
		world.places(uid, Object.fromEntries(rows.map((needId) => [needId, dealt[0].key])));
	}
	await world.go('results');

	return world;
}

describe('the class goes back from its results', () => {
	it.each([
		['waiting', 'waiting.countdown'],
		['opening', 'opening.watch'],
		['side', 'side.choose'],
		['tables', 'tables.seat'],
		['needs', 'needs.round'],
		['needsPick', 'needsPick.pick'],
		['groupProposal', 'groupProposal.write'],
		['compare', 'compare.place'],
	])('to %s: it stands at %s with a full clock, and nothing it made is gone', async (step, at) => {
		const world = await played();
		const before = madeBy(world);
		const { groups, needs } = world.game();
		expect(await world.go(step, LATER)).toMatchObject({ ok: true });
		expect(world.at()).toBe(at);
		const { clock, plan, stepIndex, partIndex, results } = world.game();
		expect(clock).toMatchObject({
			state: 'running',
			endsAt: LATER + plan.steps[stepIndex].parts[partIndex].seconds * 1_000,
		});
		expect(results).toBeUndefined();
		expect(world.game().groups).toEqual(groups);
		expect(world.game().needs.map(({ needId, text }) => [needId, text])).toEqual(
			needs.map(({ needId, text }) => [needId, text]),
		);
		expect(madeBy(world)).toEqual(before);
	});

	it.each(['waiting', 'side', 'needs', 'needsPick', 'groupProposal', 'compare'])(
		'to %s and forward again: the same results, and no placement is asked twice',
		async (step) => {
			const world = await played();
			const { results } = world.game();
			const placed = world.sets().map(({ uid, placements }) => [uid, placements]);
			await world.go(step, LATER);
			await world.go('compare', LATER + 1);
			expect(world.sets().map(({ uid, placements }) => [uid, placements])).toEqual(placed);
			await world.go('results', LATER + 2);
			expect(world.game().results).toMatchObject({
				winnerIds: results?.winnerIds,
				basis: results?.basis,
			});
		},
	);

	it('to its needs: a sentence written now is not in the needs until she mixes again', async () => {
		const world = await played();
		await world.go('needs', LATER);
		await world.teacher({ action: 'openPart', expectedSeq: world.game().seq }, LATER);
		const { needs } = world.game();
		expect(
			await world.student('g1a', { action: 'sendNeed', text: 'A new need' }, LATER),
		).toMatchObject({ ok: true });
		expect(world.fake.read(`classRawNeeds/${MAIN}--g1a`)).toMatchObject({ text: 'A new need' });
		await world.go('needsPick', LATER + 1);
		expect(world.at()).toBe('needsPick.pick');
		expect(world.game().needs.map(({ text }) => text)).toEqual(needs.map(({ text }) => text));
		expect(mixNeeds).not.toHaveBeenCalled();
	});

	it('and a new mix: picks, checks and placements start over, the texts of the groups stay', async () => {
		const world = await played();
		await world.go('needsPick', LATER);
		expect(await world.teacher({ action: 'mixAgain' }, LATER)).toMatchObject({ ok: true });
		const { needs, needsVersion, needsState } = world.game();
		expect(needsState).toBe('proposed');
		expect(needsVersion).toBe(2);
		expect(needs[0].text).toBe('New 1');
		expect(needs.every(({ points }) => points === undefined)).toBe(true);
		expect(choiceOf(world, 'g1a').needsVersion).toBe(1);

		await world.go('groupProposal', LATER + 1);
		expect(world.proposal(1)?.sent?.body).toMatchObject({ text: 'Plan 1' });
		expect(await world.go('results', LATER + 2)).toEqual({ ok: false, reason: 'no-comparison' });
		await world.go('compare', LATER + 3);
		for (const { placements } of world.sets()) expect(placements ?? {}).toEqual({});
	});

	it('to the sides: a changed side moves nobody', async () => {
		const world = await played();
		await world.go('side', LATER);
		const tables = structuredClone(world.fake.list('classTables'));
		world.fake.seed(`classSides/${classSideId(MAIN, 'g1a')}`, {
			userId: 'g1a',
			mainId: MAIN,
			side: 100,
			camp: 'b',
			lastUpdate: LATER,
		});
		await world.go('tables', LATER + 1);
		await world.go('needs', LATER + 2);
		const members = (docs: unknown[]): unknown[] =>
			(docs as { memberUids: string[] }[]).map(({ memberUids }) => memberUids);
		expect(members(world.fake.list('classTables'))).toEqual(members(tables));
	});

	it('to the seating: the class is not divided again once a group wrote', async () => {
		const world = await played();
		await world.go('tables', LATER);
		const { groups } = world.game();
		expect(await world.teacher({ action: 'seatAgain' }, LATER)).toEqual({
			ok: false,
			reason: 'groups-write',
		});
		expect(world.game().groups).toEqual(groups);
	});
});
