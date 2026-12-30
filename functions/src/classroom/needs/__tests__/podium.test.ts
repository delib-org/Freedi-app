import { callLLM } from '../../../config/openai-chat';
import { checkLanguage } from '../../../fn_profanityChecker';
import { tableOf } from './groupsWorld';
import { T0 } from './needsWorld';
import { READ, RatingWorld, modelSays } from './ratingWorld';

jest.mock('../../../fn_profanityChecker', () => ({ checkLanguage: jest.fn() }));
jest.mock('../../../config/openai-chat', () => ({ callLLM: jest.fn() }));

/** The teacher opens the podium place by place. */

const AT = T0 + 2 * READ;

async function atResults(): Promise<RatingWorld> {
	const world = new RatingWorld(4);
	world.enter('groupProposal', 1, T0);
	for (let n = 1; n <= 4; n++) await world.sends(n, `Plan ${n}`);
	await world.teacher({
		action: 'goTo',
		stepIndex: world.stepOf('rate'),
		expectedSeq: world.game().seq,
	});
	await world.press();
	await world.everyoneRates(() => 0.5);
	await world.go('results', AT);

	return world;
}
const reveal = (world: RatingWorld, place: number, now = AT) =>
	world.teacher({ action: 'revealPlace', place }, now);

beforeEach(() => {
	jest.mocked(checkLanguage).mockResolvedValue('clean');
	jest.mocked(callLLM).mockReset();
	modelSays(() => true);
});

describe('the podium', () => {
	it('is closed when the class gets to the results', async () => {
		const world = await atResults();
		expect(world.game().results).toBeDefined();
		expect(world.game().podium).toEqual({ from: 4, at: AT });
	});

	it('opens one place at a press; the same press twice opens one', async () => {
		const world = await atResults();
		expect(await reveal(world, 3, AT + 5)).toMatchObject({ ok: true });
		expect(await reveal(world, 3, AT + 6)).toMatchObject({ ok: true });
		expect(world.game().podium).toEqual({ from: 3, at: AT + 5 });
		await reveal(world, 2, AT + 9);
		expect(world.game().podium?.from).toBe(2);
		// No place is closed again, and there is none above the first.
		expect(await reveal(world, 3)).toEqual({ ok: false, reason: 'not-now' });
		expect(await reveal(world, 0)).toEqual({ ok: false, reason: 'not-now' });
	});

	it('keeps the open places when a proposal is hidden and the results are counted again', async () => {
		const world = await atResults();
		await reveal(world, 3, AT + 5);
		await world.teacher({ action: 'hideProposal', tableId: tableOf(4), hidden: true }, AT + 9);
		expect(world.game().podium).toEqual({ from: 3, at: AT + 5 });
	});

	it('closes again when the class goes back and comes again', async () => {
		const world = await atResults();
		await reveal(world, 3);
		await world.go('rate', AT + 10);
		expect(world.game().podium).toBeUndefined();
		expect(await reveal(world, 3)).toEqual({ ok: false, reason: 'not-now' });
		await world.go('results', AT + 20);
		expect(world.game().podium).toEqual({ from: 4, at: AT + 20 });
	});
});
