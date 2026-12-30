import { textBody } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { callLLM } from '../../../config/openai-chat';
import { checkLanguage } from '../../../fn_profanityChecker';
import { tableOf } from './groupsWorld';
import { T0 } from './needsWorld';
import { proposalRef } from '../proposals/proposalStore';
import * as ratingStore from '../rating/ratingStore';
import { writeResults } from '../results/writeResults';
import { READ, RatingWorld, modelSays } from './ratingWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));
jest.mock('../../../fn_profanityChecker', () => ({ checkLanguage: jest.fn() }));
jest.mock('../../../config/openai-chat', () => ({ callLLM: jest.fn() }));

/** The holes in the one promise: nothing reaches the class until the teacher lets it. */

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(checkLanguage).mockResolvedValue('clean');
	modelSays(() => true);
});

/** Every group sent "Plan n", the class waits for the teacher. */
async function reading(groups = 3): Promise<RatingWorld> {
	const world = new RatingWorld(groups);
	world.enter('groupProposal', 1, T0);
	for (let n = 1; n <= groups; n++) await world.sends(n, `Plan ${n}`);
	await world.teacher({
		action: 'goTo',
		stepIndex: world.stepOf('rate'),
		expectedSeq: world.game().seq,
	});

	return world;
}

const hashOf = (world: RatingWorld, n: number): string => world.proposal(n)?.sent?.hash ?? '';
const hands = (world: RatingWorld): string =>
	JSON.stringify(world.students().map((uid) => world.cards(uid)));
const returns = (world: RatingWorld, n: number) =>
	world.teacher({ action: 'returnProposal', tableId: tableOf(n), hash: hashOf(world, n) });
const hide = (world: RatingWorld, n: number, hidden: boolean, now = T0) =>
	world.teacher({ action: 'hideProposal', tableId: tableOf(n), hidden }, now);

/** The class rates again; group 1 sent a new version that she has not approved. */
async function unapprovedNewVersion(): Promise<RatingWorld> {
	const world = await reading(4);
	await world.press();
	await world.everyoneRates(() => 0.5);
	await world.openPart(T0 + READ);
	await world.sends(1, 'Plan 1 with a rota', T0 + READ);
	await world.teacher({ action: 'openPart', expectedSeq: world.game().seq }, T0 + 2 * READ);

	return world;
}

const resultsOf = (world: RatingWorld): NonNullable<ClassNeedsGame['results']> => {
	const { results } = world.game();
	if (!results) throw new Error('no results');

	return results;
};

describe('the results', () => {
	it('carry the text that was rated, not the one sent since', async () => {
		const world = await unapprovedNewVersion();
		await world.everyoneRates(() => 1, T0 + 2 * READ);
		await world.go('results', T0 + 3 * READ);
		const row = resultsOf(world).consensus?.proposals.find((one) => one.tableId === tableOf(1));
		expect(row?.body).toEqual(textBody('Plan 1'));
		expect(JSON.stringify(resultsOf(world))).not.toContain('with a rota');
	});

	it('keep the approved text of a group she hid and put back', async () => {
		const world = await unapprovedNewVersion();
		await world.everyoneRates(() => 1, T0 + 2 * READ);
		await world.go('results', T0 + 3 * READ);
		await hide(world, 1, true, T0 + 3 * READ);
		await hide(world, 1, false, T0 + 3 * READ);
		const row = resultsOf(world).consensus?.proposals.find((one) => one.tableId === tableOf(1));
		expect(row?.body).toEqual(textBody('Plan 1'));
	});
});

describe('the same words with another sign', () => {
	it('sent back, take the approved ones out too', async () => {
		const world = await reading(4);
		await world.press();
		await world.openPart(T0 + READ);
		await world.sends(1, 'Plan 1!', T0 + READ);
		await world.teacher(
			{ action: 'returnProposal', tableId: tableOf(1), hash: hashOf(world, 1) },
			T0 + READ,
		);
		await world.teacher({ action: 'openPart', expectedSeq: world.game().seq }, T0 + 2 * READ);
		const active = world.pool().proposals.filter((entry) => entry.active);
		expect(active.map(({ tableId }) => tableId)).not.toContain(tableOf(1));
	});
});

describe('a proposal hidden while the results are counted', () => {
	it('does not stay in the results', async () => {
		const world = await unapprovedNewVersion();
		await world.everyoneRates(() => 1, T0 + 2 * READ);
		await world.go('results', T0 + 3 * READ);
		const real = ratingStore.readRatings;
		const between = jest.spyOn(ratingStore, 'readRatings');
		between.mockImplementationOnce(async (...args) => {
			const ratings = await real(...args);
			await proposalRef(world.fake.asFirestore(), tableOf(2)).update({ hiddenAt: T0 });

			return ratings;
		});
		await writeResults(world.fake.asFirestore(), world.game(), T0 + 3 * READ);
		between.mockRestore();
		expect(JSON.stringify(resultsOf(world))).not.toContain('Plan 2');
	});
});

describe('putting back only un-hides', () => {
	it('approves nothing', async () => {
		const world = await reading();
		await hide(world, 1, true);
		await hide(world, 1, false);
		expect(world.proposal(1)?.approved).toBeUndefined();
		expect(world.proposal(1)?.hiddenAt).toBeUndefined();
	});

	it('leaves a returned text returned', async () => {
		const world = await reading();
		await returns(world, 1);
		await hide(world, 1, true);
		await hide(world, 1, false);
		expect(world.proposal(1)?.entry).toMatchObject({ state: 'returned', by: 'teacher' });
		expect(world.proposal(1)?.approved).toBeUndefined();
	});
});

describe('a text she sent back, sent again', () => {
	it.each([
		['the same words', 'Plan 1'],
		['with other case and punctuation', 'PLAN, 1!!'],
	])('stays out of the bar’s press: %s', async (_, again) => {
		const world = await reading();
		await returns(world, 1);
		await world.sends(1, 'A rota for the yard');
		await world.approves(1);
		await world.press();
		await world.openPart(T0 + READ);
		await world.sends(1, again, T0 + READ);
		expect(world.proposal(1)?.entry).toMatchObject({ state: 'returned', by: 'teacher' });
		await world.press(T0 + READ);
		expect(world.proposal(1)?.approved?.hash).not.toBe(hashOf(world, 1));
		await world.teacher({ action: 'openPart', expectedSeq: world.game().seq }, T0 + 2 * READ);
		expect(hands(world)).toContain('A rota for the yard');
		expect(hands(world).toLowerCase()).not.toContain(`"${again.toLowerCase()}"`);
		expect(world.pool().proposals.map(({ body }) => body)).not.toContainEqual(textBody(again));
	});

	it('in new words is not let in by the bar either: she approves it herself', async () => {
		const world = await reading();
		await returns(world, 1);
		await world.sends(1, 'A rota for the yard');
		expect(world.proposal(1)?.entry?.state).toBe('ok');
		await world.press();
		expect(world.proposal(1)?.approved).toBeUndefined();
		expect(hands(world)).not.toContain('A rota for the yard');
	});

	it('enters when she approves that very item', async () => {
		const world = await reading();
		await returns(world, 1);
		await world.sends(1, 'PLAN, 1');
		expect(world.proposal(1)?.entry).toMatchObject({ state: 'returned', by: 'teacher' });
		await world.approves(1);
		expect(world.proposal(1)?.returnedKeys).toEqual([]);
		await world.press();
		expect(world.ratingKey(1)).not.toBe('');
		expect(world.proposal(1)?.entry?.state).toBe('ok');
	});
});

describe('a late answer of the check', () => {
	it('is not written over her approval', async () => {
		const world = await reading();
		await returns(world, 1);
		jest.mocked(callLLM).mockImplementationOnce(async () => {
			await world.approves(1);

			return JSON.stringify({ mark: 'look' });
		});
		await world.sends(1, 'A rota for the yard');
		expect(world.proposal(1)?.approved?.hash).toBe(hashOf(world, 1));
		expect(world.proposal(1)?.entry?.state).not.toBe('look');
		await world.press();
		expect(world.ratingKey(1)).not.toBe('');
	});
});

describe('the bar’s press against a change made meanwhile', () => {
	it('approves nothing that no longer awaits it', async () => {
		const world = await reading();
		const run = world.firestore.runTransaction.bind(world.firestore);
		jest.spyOn(world.firestore, 'runTransaction').mockImplementationOnce(async (work) => {
			world.fake.seed(`classGroupProposals/${tableOf(2)}`, {
				...world.proposal(2),
				uncheckedAt: T0,
			});

			return run(work);
		});
		await world.press();
		expect(world.proposal(2)?.approved).toBeUndefined();
	});
});

describe('while the sets are being dealt', () => {
	it.each([
		['sent back', (world: RatingWorld) => returns(world, 1)],
		['hidden', (world: RatingWorld) => hide(world, 1, true)],
	])('a text that was %s is in no hand', async (_, takeOut) => {
		const world = await reading();
		const batch = world.firestore.batch.bind(world.firestore);
		let pending = true;
		jest.spyOn(world.firestore, 'batch').mockImplementation(() => {
			const real = batch();
			const commit = real.commit.bind(real);
			real.commit = async () => {
				const isDeal = pending && world.at() === 'rate.dealing';
				if (isDeal) {
					pending = false;
					await takeOut(world);
				}

				return commit();
			};

			return real;
		});
		await world.press();
		expect(pending).toBe(false);
		expect(hands(world)).toContain('Plan 2');
		expect(hands(world)).not.toContain('Plan 1');
		expect(world.ratingKey(1)).toBe('');
	});
});
