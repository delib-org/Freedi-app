import { callLLM } from '../../../config/openai-chat';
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

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(checkLanguage).mockResolvedValue('clean');
	modelSays(() => true);
});

const SECOND = 1_000;

describe('handing out when the rating opens', () => {
	it('with 4 groups every student holds the three proposals of the other groups', async () => {
		const world = await RatingWorld.rating(4);
		expect(world.at()).toBe('rate.rate');
		for (let n = 1; n <= 4; n++) {
			for (const uid of membersOf(n)) {
				expect(world.keys(uid)).toHaveLength(3);
				expect(world.keys(uid)).not.toContain(world.ratingKey(n));
				expect(world.hand(uid)).toMatchObject({ mainId: MAIN, uid, ratings: {}, left: 0 });
			}
		}
	});

	it('with 10 groups everyone holds five, and the proposals are held about equally often', async () => {
		const world = await RatingWorld.rating(10);
		const held: Record<string, number> = {};
		for (const uid of world.students()) {
			expect(new Set(world.keys(uid)).size).toBe(5);
			expect(world.hand(uid)?.left).toBe(4);
			for (const key of world.keys(uid)) held[key] = (held[key] ?? 0) + 1;
		}
		const times = Object.values(held);
		expect(times).toHaveLength(10);
		expect(Math.max(...times) - Math.min(...times)).toBeLessThanOrEqual(2);
		expect(world.counts().load).toEqual(held);
	});

	it('a card carries the text and an opaque key, never the group', async () => {
		const world = await RatingWorld.rating(4);
		const [card] = world.cards('g1a');
		expect(card).toMatchObject({ round: 1, set: 1, at: T0 });
		expect(card.body).toMatchObject({ form: 'text' });
		expect(JSON.stringify(world.hand('g1a'))).not.toContain(`${MAIN}--`.concat('2'));
		expect(Object.keys(card).sort()).toEqual(['at', 'body', 'key', 'round', 'set']);
	});

	it('is refused while fewer than two proposals are coming', async () => {
		const world = new RatingWorld(3);
		world.enter('groupProposal', 1, T0);
		await world.sends(1, 'Plan 1');
		expect(await world.go('rate')).toEqual({ ok: false, reason: 'too-few-proposals' });
	});

	it('takes the text a group never sent', async () => {
		const world = new RatingWorld(3);
		world.enter('groupProposal', 1, T0);
		await world.sends(1, 'Plan 1');
		await world.sends(2, 'Plan 2');
		world.drafts(3, { form: 'text', text: 'Only written' });
		await world.go('rate');
		expect(world.proposal(3)?.sent?.body).toEqual({ form: 'text', text: 'Only written' });
		expect(world.keys('g1a')).toHaveLength(2);
	});
});

describe('giving a face', () => {
	it('saves it, and counts the proposal as rated once', async () => {
		const world = await RatingWorld.rating(4);
		const [key] = world.keys('g1a');
		expect(await world.rates('g1a', key, 0.5)).toEqual({ ok: true, seq: world.game().seq });
		expect(world.hand('g1a')?.ratings).toEqual({ [key]: 0.5 });
		expect(world.counts().rated[key]).toBe(1);
	});

	it('may be changed at once, and is still one rating', async () => {
		const world = await RatingWorld.rating(4);
		const [key] = world.keys('g1a');
		await world.rates('g1a', key, 1);
		await world.rates('g1a', key, -1, T0 + READ + 1);
		expect(world.hand('g1a')?.ratings[key]).toBe(-1);
		expect(world.counts().rated[key]).toBe(1);
	});

	it('is refused for a proposal that is not in the student’s hand', async () => {
		const world = await RatingWorld.rating(4);
		expect(await world.rates('g1a', world.ratingKey(1), 1)).toEqual({
			ok: false,
			reason: 'not-in-hand',
		});
		expect(await world.rates('stranger', world.ratingKey(1), 1)).toEqual({
			ok: false,
			reason: 'not-in-hand',
		});
	});

	it.each([0.3, 2, '1', null])('throws on %p, which is no face', async (value) => {
		const world = await RatingWorld.rating(4);
		await expect(world.rates('g1a', world.keys('g1a')[0], value as number)).rejects.toMatchObject({
			code: 'invalid-argument',
		});
	});

	it('throws on a key that could be a path', async () => {
		const world = await RatingWorld.rating(4);
		await expect(world.rates('g1a', 'a.b', 1)).rejects.toMatchObject({ code: 'invalid-argument' });
	});

	it('counts only once the proposal could have been read: 3 seconds each', async () => {
		const world = await RatingWorld.rating(4);
		const [first, second] = world.keys('g1a');
		expect(await world.rates('g1a', first, 1, T0 + 2 * SECOND)).toEqual({
			ok: false,
			reason: 'too-soon',
		});
		expect(await world.rates('g1a', first, 1, T0 + 3 * SECOND)).toMatchObject({ ok: true });
		expect(await world.rates('g1a', second, 1, T0 + 4 * SECOND)).toEqual({
			ok: false,
			reason: 'too-soon',
		});
		expect(await world.rates('g1a', second, 1, T0 + 6 * SECOND)).toMatchObject({ ok: true });
	});

	it('is refused outside a rating part, and in a game that is not live', async () => {
		const world = await RatingWorld.rating(4);
		const [key] = world.keys('g1a');
		await world.openPart();
		expect(world.at()).toBe('rate.improve');
		expect(await world.rates('g1a', key, 1)).toEqual({ ok: false, reason: 'not-now' });
		world.setGame({ status: 'paused' });
		expect(await world.rates('g1a', key, 1)).toEqual({ ok: false, reason: 'not-live' });
	});
});

describe('asking for more', () => {
	it('gives nothing while a proposal in hand has no face', async () => {
		const world = await RatingWorld.rating(10);
		const before = world.keys('g1a');
		expect(await world.student('g1a', { action: 'rateSet' })).toMatchObject({
			ok: true,
			dealt: 0,
			left: 4,
		});
		expect(world.keys('g1a')).toEqual(before);
	});

	it('gives the rest once the set is rated, the least rated first, then nothing', async () => {
		const world = await RatingWorld.rating(10);
		for (const key of world.keys('g1a')) await world.rates('g1a', key, 0.5);
		expect(await world.student('g1a', { action: 'rateSet' }, T0 + READ)).toMatchObject({
			ok: true,
			dealt: 4,
			left: 0,
		});
		const cards = world.cards('g1a');
		expect(new Set(cards.map(({ key }) => key)).size).toBe(9);
		expect(cards.slice(5).every(({ set, round }) => set === 2 && round === 1)).toBe(true);
		for (const { key } of cards.slice(5)) await world.rates('g1a', key, 0, T0 + 2 * READ);
		expect(await world.student('g1a', { action: 'rateSet' }, T0 + 2 * READ)).toMatchObject({
			dealt: 0,
			left: 0,
		});
	});

	it('thirty phones asking at once all get an answer', async () => {
		const world = await RatingWorld.rating(10);
		for (const uid of world.students()) {
			for (const key of world.keys(uid)) await world.rates(uid, key, 0.5);
		}
		const answers = await Promise.all(
			world.students().map((uid) => world.student(uid, { action: 'rateSet' }, T0 + READ)),
		);
		expect(answers.every((answer) => answer.ok)).toBe(true);
		for (const uid of world.students()) expect(new Set(world.keys(uid)).size).toBe(9);
	});

	it('a student of the lesson with no group gets a set; a stranger does not', async () => {
		const world = await RatingWorld.rating(4);
		world.join('loose');
		expect(await world.student('loose', { action: 'rateSet' })).toMatchObject({
			ok: true,
			dealt: 4,
		});
		await expect(world.student('stranger', { action: 'rateSet' })).rejects.toMatchObject({
			code: 'permission-denied',
		});
	});
});

describe('marking a missing need', () => {
	it('needs the face first', async () => {
		const world = await RatingWorld.rating(4);
		const [key] = world.keys('g1a');
		const mark = { action: 'markMissing', key, needId: 'n2' } as const;
		expect(await world.student('g1a', mark)).toEqual({ ok: false, reason: 'rate-first' });
		await world.rates('g1a', key, 0);
		expect(await world.student('g1a', mark)).toMatchObject({ ok: true });
		expect(world.hand('g1a')?.missing).toEqual({ [key]: 'n2' });
	});

	it('takes "it misses nothing", and refuses what is not a need of the class', async () => {
		const world = await RatingWorld.rating(4);
		const [key] = world.keys('g1a');
		await world.rates('g1a', key, 0);
		expect(
			await world.student('g1a', { action: 'markMissing', key, needId: 'none' }),
		).toMatchObject({
			ok: true,
		});
		await expect(
			world.student('g1a', { action: 'markMissing', key, needId: 'n9' }),
		).rejects.toMatchObject({ code: 'invalid-argument' });
	});

	it('is only for the first rating part', async () => {
		const world = await RatingWorld.rating(4);
		const [key] = world.keys('g1a');
		await world.rates('g1a', key, 0);
		await world.openPart();
		await world.openPart(T0 + 2 * READ);
		expect(world.at()).toBe('rate.rateAgain');
		expect(await world.student('g1a', { action: 'markMissing', key, needId: 'n1' })).toEqual({
			ok: false,
			reason: 'not-now',
		});
	});
});

describe('the improve part', () => {
	/** Every holder of group 1's proposal gave a face; `markers` of them said it misses n2. */
	async function marked(markers: number, groups = 4): Promise<RatingWorld> {
		const world = await RatingWorld.rating(groups);
		const key = world.ratingKey(1);
		await world.allRate(1, 0.5);
		const holders = world.students().filter((uid) => world.keys(uid).includes(key));
		for (const uid of holders.slice(0, markers)) {
			await world.student(uid, { action: 'markMissing', key, needId: 'n2' }, T0 + READ);
		}

		return world;
	}

	it('gives each group what the class marked, as counts on its own proposal', async () => {
		const world = await marked(4);
		await world.openPart();
		expect(world.at()).toBe('rate.improve');
		expect(world.proposal(1)?.marks).toEqual({
			hash: world.proposal(1)?.sent?.hash,
			counts: { n2: 4 },
			raters: 9,
			score: 0.5,
			comments: [],
			builtAt: T0 + READ,
		});
		expect(world.proposal(2)?.marks?.counts).toEqual({});
	});

	it('does not tell a group what only one student marked', async () => {
		const world = await marked(1);
		await world.openPart();
		expect(world.proposal(1)?.marks?.counts).toEqual({});
	});

	it('shows no marks of fewer than three raters', async () => {
		const world = await RatingWorld.rating(4);
		const key = world.ratingKey(1);
		for (const uid of ['g2a', 'g2b']) {
			await world.rates(uid, key, 0);
			await world.student(uid, { action: 'markMissing', key, needId: 'n2' }, T0 + READ);
		}
		await world.openPart();
		expect(world.proposal(1)?.marks?.counts).toEqual({});
	});

	it('gives a hidden proposal no marks', async () => {
		const world = await marked(4);
		await world.teacher({ action: 'hideProposal', tableId: tableOf(1), hidden: true });
		await world.openPart();
		expect(world.proposal(1)?.marks).toBeUndefined();
	});

	it('lets a group write and send again, and no student rate', async () => {
		const world = await marked(3);
		await world.openPart();
		expect(await world.sends(1, 'Plan 1, with a turn for everyone', T0 + READ)).toMatchObject({
			ok: true,
			entry: 'ok',
		});
		expect(world.proposal(1)?.sent?.version).toBe(2);
	});

	it('may be ended early by the teacher, like the first rating part', async () => {
		const world = await RatingWorld.rating(4);
		expect(await world.openPart()).toMatchObject({ ok: true });
		expect(await world.openPart(T0 + 2 * READ)).toMatchObject({ ok: true });
		expect(world.at()).toBe('rate.rateAgain');
		expect(await world.openPart(T0 + 3 * READ)).toEqual({ ok: false, reason: 'not-now' });
	});
});

describe('rating again', () => {
	/** Everyone rated everything; group 1 then sent a new text; the class rates again. */
	async function again(groups = 4): Promise<{ world: RatingWorld; oldKey: string }> {
		const world = await RatingWorld.rating(groups);
		await world.everyoneRates(() => 0.5);
		const oldKey = world.ratingKey(1);
		await world.openPart();
		await world.sends(1, 'Plan 1, improved', T0 + READ);
		await world.openPart(T0 + 2 * READ);

		return { world, oldKey };
	}

	it('a text that changed is new to everyone: a new key, no ratings, in every other hand', async () => {
		const { world, oldKey } = await again();
		expect(world.at()).toBe('rate.rateAgain');
		const key = world.ratingKey(1);
		expect(key).not.toBe(oldKey);
		for (const uid of world.students()) {
			const isOwn = membersOf(1).includes(uid);
			expect(world.keys(uid).includes(key)).toBe(!isOwn);
			expect(world.keys(uid)).not.toContain(oldKey);
		}
		const card = world.cards('g2a').find((one) => one.key === key);
		expect(card).toMatchObject({ round: 2, improved: true, body: { text: 'Plan 1, improved' } });
		expect(world.counts().rated[key]).toBeUndefined();
	});

	it('a text that did not change keeps its ratings and its key', async () => {
		const { world } = await again();
		const key = world.ratingKey(2);
		expect(world.keys('g1a')).toContain(key);
		expect(world.hand('g1a')?.ratings[key]).toBe(0.5);
		expect(world.counts().rated[key]).toBe(9);
	});

	it('takes the text on a group’s screen when the time ended, also when it sent before', async () => {
		const world = await RatingWorld.rating(4);
		await world.openPart();
		world.drafts(2, { form: 'text', text: 'Plan 2, changed but not sent' });
		await world.openPart(T0 + 2 * READ);
		expect(world.proposal(2)?.sent).toMatchObject({
			version: 2,
			body: { text: 'Plan 2, changed but not sent' },
		});
		expect(
			world.cards('g1a').some(({ body }) => 'text' in body && body.text.includes('changed')),
		).toBe(true);
	});

	it('keeps the sent text and tells the group when the newer one is too long', async () => {
		const world = await RatingWorld.rating(4);
		await world.openPart();
		const long = Array.from({ length: 500 }, (_, i) => `word${i}`).join(' ');
		world.drafts(2, { form: 'text', text: long });
		await world.openPart(T0 + 2 * READ);
		expect(world.proposal(2)?.sent?.version).toBe(1);
		expect(world.proposal(2)?.unsent).toEqual({ problem: 'too-long', at: T0 + 2 * READ });
	});

	it('same text sent again is no new text', async () => {
		const world = await RatingWorld.rating(4);
		await world.everyoneRates(() => 1);
		const key = world.ratingKey(1);
		await world.openPart();
		await world.sends(1, 'Plan 1', T0 + READ);
		await world.openPart(T0 + 2 * READ);
		expect(world.ratingKey(1)).toBe(key);
		expect(world.proposal(1)?.sent?.version).toBe(1);
	});
});

describe('old games', () => {
	it('a game started before the rating never takes a draft over what was sent', async () => {
		const { GroupsWorld } = await import('./groupsWorld');
		const world = new GroupsWorld(3);
		world.enter('groupProposal', 1, T0);
		for (let n = 1; n <= 3; n++) await world.sends(n, `Plan ${n}`);
		world.drafts(2, { form: 'text', text: 'Written after sending' });
		await world.go('compare');
		expect(world.at()).toBe('compare.place');
		expect(world.proposal(2)?.sent).toMatchObject({ version: 1, body: { text: 'Plan 2' } });
		expect(world.proposal(2)?.entry).toBeUndefined();
		expect(
			jest
				.mocked(callLLM)
				.mock.calls.every(([{ system }]) => !system?.includes('ONE concrete step')),
		).toBe(true);
	});
});
