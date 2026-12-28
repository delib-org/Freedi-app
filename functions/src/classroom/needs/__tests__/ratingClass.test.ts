import { calcAgreement } from '@freedi/shared-types';
import { callLLM } from '../../../config/openai-chat';
import { checkLanguage } from '../../../fn_profanityChecker';
import { ENTRY_SYSTEM_PROMPT } from '../ai/entryPrompt';
import { newGame } from '../engine/newGame';
import { needsStage } from '../fn_classNeedsStage';
import { tableOf } from './groupsWorld';
import { MAIN, NEEDS_SNAPSHOT, T0, TEACHER } from './needsWorld';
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

const entryCalls = (): number =>
	jest.mocked(callLLM).mock.calls.filter(([{ system }]) => system === ENTRY_SYSTEM_PROMPT).length;

function writing(): RatingWorld {
	const world = new RatingWorld(3);
	world.enter('groupProposal', 1, T0);

	return world;
}

describe('a new game', () => {
	it('has the rating as its step 8, with its four parts', () => {
		const step = newGame(MAIN, NEEDS_SNAPSHOT, T0)?.plan.steps.find(({ key }) => key === 'rate');
		expect(step?.type).toBe('rate');
		expect(step?.parts.map(({ key, seconds }) => [key, seconds])).toEqual([
			['dealing', 0],
			['rate', 150],
			['improve', 120],
			['rateAgain', 180],
		]);
	});
});

describe('the entry check', () => {
	it('lets in a text with a step, and says so to the group that sent it', async () => {
		const world = writing();
		expect(await world.sends(1, 'Each class gets the yard one day a week')).toMatchObject({
			ok: true,
			entry: 'ok',
		});
		expect(world.proposal(1)?.entry).toMatchObject({ state: 'ok', by: 'ai', checkedAt: T0 });
	});

	it('returns a text with no step: it is sent, and not in the rating', async () => {
		const world = writing();
		modelSays((text) => !text.includes('good for everyone'));
		expect(await world.sends(1, 'It should be good for everyone')).toMatchObject({
			ok: true,
			entry: 'returned',
		});
		await world.sends(2, 'Plan 2');
		await world.sends(3, 'Plan 3');
		await world.go('rate');
		expect(world.ratingKey(1)).toBe('');
		expect(world.keys('g2a')).toHaveLength(1);
		// Its members rate like everyone.
		expect(world.keys('g1a')).toHaveLength(2);
	});

	it('a check that fails lets the text in, marked for the teacher', async () => {
		const world = writing();
		modelSays(() => 'broken');
		expect(await world.sends(1, 'Plan 1')).toMatchObject({ ok: true, entry: 'unchecked' });
		expect(world.proposal(1)?.entry?.state).toBe('unchecked');
		modelSays(() => true);
		await world.sends(2, 'Plan 2');
		await world.go('rate');
		expect(world.ratingKey(1)).not.toBe('');
	});

	it('asks once about a text, and again when it changes', async () => {
		const world = writing();
		await world.sends(1, 'Plan 1');
		await world.sends(1, 'Plan 1');
		expect(entryCalls()).toBe(1);
		await world.sends(1, 'Plan 1, with a rota');
		expect(entryCalls()).toBe(2);
		await world.sends(2, 'Plan 2');
		await world.go('rate');
		expect(entryCalls()).toBe(3);
	});

	it('checks a text that was taken from a draft', async () => {
		const world = writing();
		await world.sends(1, 'Plan 1');
		await world.sends(2, 'Plan 2');
		modelSays((text) => text !== 'We will see');
		world.drafts(3, { form: 'text', text: 'We will see' });
		await world.go('rate');
		expect(world.proposal(3)?.entry?.state).toBe('returned');
		expect(world.ratingKey(3)).toBe('');
	});

	it('half a sentence on the screen does not push out a good text that was sent', async () => {
		const world = writing();
		modelSays((text) => text !== 'And also we');
		for (const n of [1, 2, 3]) await world.sends(n, `Plan ${n}`);
		world.drafts(1, { form: 'text', text: 'And also we' });
		await world.go('rate');
		expect(world.proposal(1)).toMatchObject({
			sent: { version: 1, body: { text: 'Plan 1' } },
			unsent: { problem: 'returned' },
		});
		expect(world.ratingKey(1)).not.toBe('');
	});

	it('the teacher’s "put back" beats the check, and the class gets the text at once', async () => {
		const world = writing();
		modelSays((text) => text !== 'Be nice');
		await world.sends(1, 'Be nice');
		await world.sends(2, 'Plan 2');
		await world.sends(3, 'Plan 3');
		await world.go('rate');
		for (const uid of ['g2a', 'g3a']) {
			for (const key of world.keys(uid)) await world.rates(uid, key, 0);
		}
		await world.teacher({ action: 'hideProposal', tableId: tableOf(1), hidden: false }, T0 + READ);
		expect(world.proposal(1)?.entry).toMatchObject({ state: 'ok', by: 'teacher' });
		const key = world.ratingKey(1);
		expect(key).not.toBe('');
		expect(await world.student('g2a', { action: 'rateSet' }, T0 + READ)).toMatchObject({
			dealt: 1,
		});
		expect(world.keys('g2a')).toContain(key);
	});

	it('a returned text that the group fixes enters when the class rates again', async () => {
		const world = writing();
		modelSays((text) => text !== 'Be nice');
		await world.sends(1, 'Be nice');
		await world.sends(2, 'Plan 2');
		await world.sends(3, 'Plan 3');
		await world.go('rate');
		await world.openPart();
		expect(world.proposal(1)?.marks).toBeUndefined();
		expect(await world.sends(1, 'A rota for the yard', T0 + READ)).toMatchObject({ entry: 'ok' });
		await world.openPart(T0 + 2 * READ);
		expect(world.keys('g2a')).toContain(world.ratingKey(1));
	});

	it('a new text that is returned leaves the one before it in the rating', async () => {
		const world = await RatingWorld.rating(3);
		await world.everyoneRates(() => 1);
		const key = world.ratingKey(1);
		await world.openPart();
		modelSays((text) => text !== 'whatever');
		expect(await world.sends(1, 'whatever', T0 + READ)).toMatchObject({ entry: 'returned' });
		await world.openPart(T0 + 2 * READ);
		expect(world.ratingKey(1)).toBe(key);
		expect(world.keys('g2a')).toContain(key);
	});
});

describe('the teacher hides a proposal while the class rates', () => {
	it('it leaves every hand; the faces it got stay, and come back with it', async () => {
		const world = await RatingWorld.rating(4);
		const key = world.ratingKey(2);
		await world.rates('g1a', key, 1);
		await world.teacher({ action: 'hideProposal', tableId: tableOf(2), hidden: true }, T0 + READ);
		for (const uid of world.students()) expect(world.keys(uid)).not.toContain(key);
		expect(await world.rates('g1b', key, 1)).toEqual({ ok: false, reason: 'not-in-hand' });
		expect(world.hand('g1a')?.ratings[key]).toBe(1);

		await world.teacher({ action: 'hideProposal', tableId: tableOf(2), hidden: false }, T0 + READ);
		expect(world.ratingKey(2)).toBe(key);
		expect(world.keys('g1a')).toContain(key);
		// Who gave it no face yet asks, and gets it.
		expect(world.keys('g1b')).not.toContain(key);
		for (const other of world.keys('g1b')) await world.rates('g1b', other, 0);
		await world.student('g1b', { action: 'rateSet' }, T0 + READ);
		expect(world.keys('g1b')).toContain(key);
	});

	it('put back when the class rates again, it is offered to all and comes first', async () => {
		const world = await RatingWorld.rating(6);
		await world.openPart();
		await world.openPart(T0 + 2 * READ);
		const key = world.ratingKey(1);
		for (const hidden of [true, false]) {
			await world.teacher({ action: 'hideProposal', tableId: tableOf(1), hidden }, T0 + 2 * READ);
		}
		const others = world.students().filter((uid) => !uid.startsWith('g1'));
		for (const uid of others) expect(world.hand(uid)?.left).toBeGreaterThan(0);
		for (const uid of others) {
			for (const card of world.keys(uid)) await world.rates(uid, card, 0, T0 + 3 * READ);
			await world.student(uid, { action: 'rateSet' }, T0 + 3 * READ);
			expect(world.keys(uid)).toContain(key);
		}
	});

	it('let in after the check returned it, it can be asked for', async () => {
		const world = writing();
		modelSays((text) => text !== 'Be nice');
		await world.sends(1, 'Be nice');
		for (const n of [2, 3]) await world.sends(n, `Plan ${n}`);
		await world.go('rate');
		expect(world.hand('g2a')?.left).toBe(0);
		await world.teacher({ action: 'hideProposal', tableId: tableOf(1), hidden: false }, T0 + READ);
		expect(world.hand('g2a')?.left).toBe(1);
		expect(world.hand('g1a')?.left).toBe(0);
	});
});

describe('a student who gets a seat during the rating', () => {
	it('a latecomer gets a first set without the proposal of the group they joined', async () => {
		const world = await RatingWorld.rating(4);
		world.join('late');
		expect(
			await world.student('late', { action: 'lateJoin', side: 20, ranked: ['n3', 'n2', 'n1'] }),
		).toMatchObject({ ok: true });
		const table = world.fake
			.list('classTables')
			.find((one) => (one.memberUids as string[]).includes('late'));
		const n = Number(String(table?.tableId).split('--')[1]);
		expect(world.keys('late')).toHaveLength(3);
		expect(world.keys('late')).not.toContain(world.ratingKey(n));
	});

	it('a latecomer in the improve part gets no set until the class rates again', async () => {
		const world = await RatingWorld.rating(4);
		await world.openPart();
		world.join('late');
		await world.student('late', { action: 'lateJoin', side: 20 }, T0 + READ);
		expect(world.keys('late')).toHaveLength(0);
		await world.openPart(T0 + 2 * READ);
		expect(world.keys('late')).toHaveLength(3);
	});

	it('a moved student loses the card of the new group, and the face they gave it does not count', async () => {
		const world = await RatingWorld.rating(4);
		const key = world.ratingKey(2);
		await world.allRate(2, 1);
		await world.teacher({ action: 'moveStudent', uid: 'g1a', toTableId: tableOf(2) }, T0 + READ);
		expect(world.keys('g1a')).not.toContain(key);
		expect(world.hand('g1a')?.ratings[key]).toBe(1);
		const stage = await needsStage(world.firestore, TEACHER, { mainId: MAIN });
		expect(stage.rating?.ratingsByTable[tableOf(2)]).toBe(8);
	});
});

describe('what the teacher’s screen may know', () => {
	it('who finished the first set, ratings per proposal, and how many gave one face', async () => {
		const world = await RatingWorld.rating(10);
		for (const key of world.keys('g1a')) await world.rates('g1a', key, 1);
		const [first, second] = world.keys('g1b');
		await world.rates('g1b', first, 0.5);
		await world.rates('g1b', second, -0.5);
		const stage = await needsStage(world.firestore, TEACHER, { mainId: MAIN });
		expect(stage.rating).toMatchObject({
			round: 1,
			doneUids: ['g1a'],
			sameFace: 1,
			fewestRatings: 0,
		});
		expect(stage.rating?.studentUids).toHaveLength(30);
		expect(Object.values(stage.rating?.ratingsByTable ?? {}).reduce((a, b) => a + b, 0)).toBe(7);
		expect(stage.rating?.improving).toBeUndefined();
		// Never a face, a key or a need.
		expect(Object.keys(stage.rating ?? {}).sort()).toEqual([
			'doneUids',
			'fewestRatings',
			'ratingsByTable',
			'round',
			'sameFace',
			'studentUids',
		]);
	});

	it('from the improve part on: how many groups sent a new text, and the first set of round 2', async () => {
		const world = await RatingWorld.rating(4);
		await world.everyoneRates(() => 0.5);
		await world.openPart();
		await world.sends(1, 'Plan 1, improved', T0 + READ);
		await world.openPart(T0 + 2 * READ);
		let stage = await needsStage(world.firestore, TEACHER, { mainId: MAIN });
		expect(stage.rating).toMatchObject({
			round: 2,
			doneUids: [],
			improving: { groups: 4, sentNew: 1 },
		});
		await world.allRate(1, 1, T0 + 3 * READ);
		stage = await needsStage(world.firestore, TEACHER, { mainId: MAIN });
		expect(stage.rating?.doneUids).toHaveLength(9);
		expect(stage.rating?.ratingsByTable[tableOf(1)]).toBe(9);
	});

	it('is for the teacher alone', async () => {
		const world = await RatingWorld.rating(4);
		await expect(needsStage(world.firestore, 'g1a', { mainId: MAIN })).rejects.toMatchObject({
			code: 'permission-denied',
		});
	});
});

describe('the results of a game that rates', () => {
	/** Four groups; proposal 1 gets happy faces, 2 half happy, 3 neutral, 4 sad. */
	const FACES: Record<number, number> = { 1: 1, 2: 0.5, 3: 0, 4: -1 };

	async function rated(): Promise<RatingWorld> {
		const world = await RatingWorld.rating(4);
		await world.everyoneRates((n) => FACES[n]);

		return world;
	}

	it('are the consensus scores: winner, n of N, and the split of faces', async () => {
		const world = await rated();
		expect(await world.go('results', T0 + READ)).toMatchObject({ ok: true });
		const { results } = world.game();
		expect(results).toMatchObject({
			basis: 'consensus',
			winnerIds: [tableOf(1)],
			winners: [{ tableId: tableOf(1), body: { text: 'Plan 1' } }],
			champions: {},
			goal: { share: 0.3, reached: true },
			needsVersion: 1,
		});
		expect(results?.consensus).toMatchObject({
			outcome: 'winner',
			leadingIds: [],
			minRatings: 3,
			students: 12,
		});
		expect(results?.consensus?.proposals[0]).toEqual({
			tableId: tableOf(1),
			ranked: true,
			score: calcAgreement(9, 9, 9, 9),
			n: 9,
			N: 9,
			faces: [0, 0, 0, 0, 9],
		});
		expect(results?.order.map(({ tableId, place }) => [tableId, place])).toEqual([
			[tableOf(1), 1],
			[tableOf(2), 2],
			[tableOf(3), 3],
			[tableOf(4), 4],
		]);
		expect(results?.goal.best).toBe(results?.consensus?.proposals[0].score);
	});

	it('count the class’s own size, so few raters of many give a careful score', async () => {
		const world = await rated();
		world.fake.seed(`statements/${MAIN}`, {
			...world.fake.read(`statements/${MAIN}`),
			statementSettings: { classGameKind: 'needs', studentCount: 30 },
		});
		await world.go('results', T0 + READ);
		const [first] = world.game().results?.consensus?.proposals ?? [];
		expect(first).toMatchObject({ n: 9, N: 27 });
		expect(first.score).toBe(calcAgreement(9, 9, 9, 27));
		expect(world.game().results?.consensus?.students).toBe(30);
	});

	it('name leading proposals when the first is not clearly ahead', async () => {
		const world = await RatingWorld.rating(4);
		await world.everyoneRates((n) => (n <= 2 ? 1 : -0.5));
		await world.go('results', T0 + READ);
		expect(world.game().results).toMatchObject({
			winnerIds: [],
			consensus: { outcome: 'leading', leadingIds: [tableOf(1), tableOf(2)] },
		});
		expect(world.game().results?.winners?.map(({ tableId }) => tableId)).toEqual([
			tableOf(1),
			tableOf(2),
		]);
	});

	it('leave a proposal with too few ratings without a score', async () => {
		const world = await RatingWorld.rating(4);
		await world.allRate(1, 1);
		await world.rates('g1a', world.ratingKey(2), 1);
		await world.go('results', T0 + READ);
		const { consensus, order } = world.game().results ?? {};
		expect(order?.map(({ tableId }) => tableId)).toEqual([tableOf(1)]);
		expect(consensus?.proposals.find(({ tableId }) => tableId === tableOf(2))).toMatchObject({
			ranked: false,
			n: 1,
		});
	});

	it('leave out a hidden proposal, also one hidden at the results', async () => {
		const world = await rated();
		await world.go('results', T0 + READ);
		await world.teacher({ action: 'hideProposal', tableId: tableOf(1), hidden: true }, T0 + READ);
		expect(world.game().results?.winnerIds).toEqual([tableOf(2)]);
		expect(world.game().results?.consensus?.proposals.map(({ tableId }) => tableId)).not.toContain(
			tableOf(1),
		);
		await world.teacher({ action: 'hideProposal', tableId: tableOf(1), hidden: false }, T0 + READ);
		expect(world.game().results?.winnerIds).toEqual([tableOf(1)]);
	});

	it('count only the faces of the text in play, after a group improved', async () => {
		const world = await rated();
		await world.openPart();
		await world.sends(4, 'Plan 4, much better', T0 + READ);
		await world.openPart(T0 + 2 * READ);
		await world.go('results', T0 + 3 * READ);
		const fourth = world
			.game()
			.results?.consensus?.proposals.find(({ tableId }) => tableId === tableOf(4));
		expect(fourth).toMatchObject({ ranked: false, n: 0, faces: [0, 0, 0, 0, 0] });
	});

	it('are refused while nobody rated', async () => {
		const world = await RatingWorld.rating(4);
		expect(await world.go('results', T0 + READ)).toEqual({ ok: false, reason: 'no-comparison' });
	});

	it('never ask the model which needs a proposal answers', async () => {
		const world = await rated();
		jest.mocked(callLLM).mockClear();
		await world.go('results', T0 + READ);
		expect(callLLM).not.toHaveBeenCalled();
	});
});

describe('going back', () => {
	it('to the group proposal and on again keeps every face; only a changed text starts anew', async () => {
		const world = await RatingWorld.rating(4);
		await world.everyoneRates(() => 0.5);
		const [key1, key2] = [world.ratingKey(1), world.ratingKey(2)];
		await world.go('groupProposal', T0 + READ);
		expect(world.at()).toBe('groupProposal.write');
		await world.sends(1, 'Plan 1, written again', T0 + READ);
		await world.go('rate', T0 + 2 * READ);
		expect(world.at()).toBe('rate.rate');
		expect(world.ratingKey(2)).toBe(key2);
		expect(world.hand('g1a')?.ratings[key2]).toBe(0.5);
		expect(world.counts().rated[key2]).toBe(9);
		const fresh = world.ratingKey(1);
		expect(fresh).not.toBe(key1);
		for (const uid of ['g2a', 'g3b', 'g4c']) expect(world.keys(uid)).toContain(fresh);
		expect(world.keys('g1a')).not.toContain(fresh);
	});

	it('from the results enters the rating at its first part, with the faces and the marks kept', async () => {
		const world = await RatingWorld.rating(4);
		await world.everyoneRates(() => 0.5);
		const key = world.ratingKey(2);
		await world.student('g1a', { action: 'markMissing', key, needId: 'n3' }, T0 + READ);
		await world.go('results', T0 + READ);
		await world.go('rate', T0 + 2 * READ);
		expect(world.at()).toBe('rate.rate');
		expect(world.hand('g1a')).toMatchObject({ ratings: { [key]: 0.5 }, missing: { [key]: 'n3' } });
		expect(world.keys('g1a')).toHaveLength(3);
		expect(await world.rates('g1a', key, 1, T0 + 2 * READ)).toMatchObject({ ok: true });
	});
});
