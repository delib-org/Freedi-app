import { textBody } from '@freedi/shared-types';
import type { ClassNeedsApproveResponse } from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { membersOf, tableOf } from './groupsWorld';
import { MAIN, T0 } from './needsWorld';
import { READ, RatingWorld, modelSays } from './ratingWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));
jest.mock('../../../fn_profanityChecker', () => ({ checkLanguage: jest.fn() }));
jest.mock('../../../config/openai-chat', () => ({ callLLM: jest.fn() }));

const JOKE = 'Put a dog collar on the principal';

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(checkLanguage).mockResolvedValue('clean');
	modelSays((text) => (text === JOKE ? 'look' : true));
});

/** Every group sent, the class waits for the teacher. */
async function reading(texts: string[] = [JOKE, 'Plan 2', 'Plan 3']): Promise<RatingWorld> {
	const world = new RatingWorld(texts.length);
	world.enter('groupProposal', 1, T0);
	for (const [i, text] of texts.entries()) await world.sends(i + 1, text);
	await world.teacher({
		action: 'goTo',
		stepIndex: world.stepOf('rate'),
		expectedSeq: world.game().seq,
	});

	return world;
}

const hashOf = (world: RatingWorld, n: number): string => world.proposal(n)?.sent?.hash ?? '';
const textsInHands = (world: RatingWorld): string =>
	JSON.stringify(world.students().map((uid) => world.cards(uid)));
const returns = (world: RatingWorld, n: number, hash = hashOf(world, n)) =>
	world.teacher({ action: 'returnProposal', tableId: tableOf(n), hash });

describe('before the teacher lets anything through', () => {
	it('marks a joke for her, and nothing reaches the class', async () => {
		const world = await reading();
		expect(world.at()).toBe('rate.teacherRead');
		expect(world.proposal(1)?.entry?.state).toBe('look');
		expect(world.proposal(2)?.entry?.state).toBe('ok');
		expect(textsInHands(world)).not.toContain('Plan 2');
		expect(world.pool()).toBeUndefined();
	});

	it('deals approved texts only, whatever way the dealing was reached', async () => {
		const world = await reading();
		await world.openPart(T0);
		expect(textsInHands(world)).not.toContain('Plan');
		expect(textsInHands(world)).not.toContain('collar');
	});

	it('a student who asks for a set gets none of it', async () => {
		const world = await reading();
		expect(await world.student('g2a', { action: 'rateSet' })).toEqual({
			ok: false,
			reason: 'not-now',
		});
	});
});

describe('the bar’s press', () => {
	it('approves what passed, opens the rating, and is safe to repeat', async () => {
		const world = await reading();
		expect(await world.press()).toMatchObject({ ok: true, approved: 2, changed: [] });
		expect(world.at()).toBe('rate.rate');
		expect(world.proposal(1)?.approved).toBeUndefined();
		expect(world.proposal(2)?.approved).toMatchObject({ hash: hashOf(world, 2), by: 'teacher' });
		expect(world.ratingKey(1)).toBe('');
		expect(textsInHands(world)).not.toContain('collar');
		const { seq } = world.game();
		const hands = textsInHands(world);
		expect(await world.press()).toMatchObject({ ok: true, approved: 0 });
		expect(world.game().seq).toBe(seq);
		expect(textsInHands(world)).toBe(hands);
	});

	it('stays when fewer than two texts would be in play, and keeps what was approved', async () => {
		const world = await reading([JOKE, 'Plan 2']);
		expect(await world.press()).toEqual({ ok: false, reason: 'too-few-proposals' });
		expect(world.at()).toBe('rate.teacherRead');
		expect(world.proposal(2)?.approved).toBeDefined();
		await world.approves(1);
		expect(await world.press()).toMatchObject({ ok: true });
		expect(world.at()).toBe('rate.rate');
	});

	it('leaves a class with too few its way to the results', async () => {
		const world = await reading([JOKE, 'Plan 2']);
		await world.press();
		expect(await world.go('results')).toMatchObject({ ok: true });
	});

	it('tells of a text that changed since she read it, and leaves that one', async () => {
		const world = await reading();
		const items = [{ tableId: tableOf(2), hash: 'what she read before' }];
		const answer = (await world.teacher({
			action: 'approveProposals',
			items,
		})) as ClassNeedsApproveResponse;
		expect(answer).toMatchObject({ ok: true, approved: 0, changed: [tableOf(2)] });
		expect(world.proposal(2)?.approved).toBeUndefined();
	});

	it('is refused in a game without her check', async () => {
		const world = await reading();
		const { plan } = world.game();
		world.setGame({ plan: { ...plan, rules: { ...plan.rules, teacherCheck: false } } });
		expect(await world.press()).toEqual({ ok: false, reason: 'not-now' });
	});
});

describe('sending a proposal back', () => {
	it('lets the returned group, and no other, send again while she reads', async () => {
		const world = await reading();
		expect(await world.sends(2, 'Plan 2, better')).toEqual({ ok: false, reason: 'not-now' });
		expect(await returns(world, 1)).toMatchObject({ ok: true });
		expect(world.proposal(1)?.entry).toMatchObject({ state: 'returned', by: 'teacher' });
		expect(await world.sends(1, 'A rota for the yard')).toMatchObject({ ok: true, entry: 'ok' });
		await world.press();
		expect(world.ratingKey(1)).not.toBe('');
	});

	it('refuses a text that changed', async () => {
		const world = await reading();
		expect(await returns(world, 2, 'older')).toEqual({ ok: false, reason: 'text-changed' });
	});

	it('takes a text that was approved out of every hand', async () => {
		const world = await reading(['Plan 1', 'Plan 2', 'Plan 3']);
		await world.press();
		const key = world.ratingKey(1);
		await returns(world, 1);
		expect(world.proposal(1)?.approved).toBeUndefined();
		for (const uid of world.students()) expect(world.keys(uid)).not.toContain(key);
	});
});

describe('hiding', () => {
	it('putting a text back also approves it', async () => {
		const world = await reading();
		const hide = (hidden: boolean) =>
			world.teacher({ action: 'hideProposal', tableId: tableOf(1), hidden });
		await hide(true);
		await hide(false);
		expect(world.proposal(1)?.approved?.hash).toBe(hashOf(world, 1));
		await world.press();
		expect(world.ratingKey(1)).not.toBe('');
	});
});

describe('new versions while the class rates again', () => {
	const PART = 150_000;
	const START = T0 + 2 * READ;

	/** The class rates again, and group 1 sent a new version in the improve part. */
	async function again(): Promise<{ world: RatingWorld; oldKey: string }> {
		const world = await reading(['Plan 1', 'Plan 2', 'Plan 3', 'Plan 4']);
		await world.press();
		await world.everyoneRates(() => 0.5);
		const oldKey = world.ratingKey(1);
		await world.openPart(T0 + READ);
		await world.sends(1, 'Plan 1 with a rota', T0 + READ);
		// Past the world's own press, so that the new version is still waiting.
		await world.teacher({ action: 'openPart', expectedSeq: world.game().seq }, START);
		expect(world.at()).toBe('rate.rateAgain');

		return { world, oldKey };
	}

	it('keeps the earlier text in play until she approves the new one', async () => {
		const { world, oldKey } = await again();
		expect(world.ratingKey(1)).toBe(oldKey);
		expect(world.keys('g2a')).toContain(oldKey);
		expect(textsInHands(world)).not.toContain('with a rota');
	});

	it('hands it out in place of the earlier one, with what is left to ask for', async () => {
		const { world, oldKey } = await again();
		await world.approves(1, START + 1_000);
		const key = world.ratingKey(1);
		expect(key).not.toBe(oldKey);
		for (let n = 2; n <= 4; n++) {
			for (const uid of membersOf(n)) {
				expect(world.keys(uid)).toContain(key);
				expect(world.keys(uid)).not.toContain(oldKey);
				expect(world.hand(uid)?.left).toBe(0);
			}
		}
		for (const uid of membersOf(1)) expect(world.keys(uid)).not.toContain(key);
		expect(world.counts().load[key]).toBe(9);
	});

	it('is too late with less than a minute left, and the earlier text counts', async () => {
		const { world, oldKey } = await again();
		const late = START + PART - 59_000;
		expect(await world.approves(1, late)).toEqual({ ok: false, reason: 'too-late' });
		expect(await world.press(late)).toEqual({ ok: false, reason: 'too-late' });
		expect(world.ratingKey(1)).toBe(oldKey);
	});

	it('takes a draft left on a screen, unapproved', async () => {
		const world = await reading(['Plan 1', 'Plan 2', 'Plan 3']);
		await world.press();
		await world.teacher({ action: 'openPart', expectedSeq: world.game().seq }, T0 + READ);
		world.drafts(1, textBody('Only written'));
		await world.teacher({ action: 'openPart', expectedSeq: world.game().seq }, START);
		expect(world.proposal(1)?.sent?.body).toEqual(textBody('Only written'));
		expect(JSON.stringify(world.pool())).not.toContain('Only written');
		expect(world.proposal(1)?.mainId).toBe(MAIN);
	});
});
