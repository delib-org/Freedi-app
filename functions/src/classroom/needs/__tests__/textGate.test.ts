import { callLLM } from '../../../config/openai-chat';
import { checkLanguage } from '../../../fn_profanityChecker';
import { GroupsWorld } from './groupsWorld';
import { MAIN, T0 } from './needsWorld';
import { READ, RatingWorld, modelSays } from './ratingWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));
jest.mock('../../../fn_profanityChecker', () => ({ checkLanguage: jest.fn() }));
jest.mock('../../../config/openai-chat', () => ({ callLLM: jest.fn() }));

const says = (verdict: object): void =>
	void jest.mocked(callLLM).mockResolvedValue(JSON.stringify(verdict));

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(checkLanguage).mockResolvedValue('clean');
	says({ state: 'ok' });
});

describe('a need at the door', () => {
	const NEEDS_WRITE = 2;
	const world = (): GroupsWorld => {
		const made = new GroupsWorld(2);
		made.enter('needs', NEEDS_WRITE, T0);

		return made;
	};
	const send = (at: GroupsWorld, text: string, advised?: number) =>
		at.student('g1a', { action: 'sendNeed', text, advised });
	const kept = (at: GroupsWorld) => at.fake.read(`classRawNeeds/${MAIN}--g1a`);

	it('a solution comes back with a need to start from, and is not kept', async () => {
		const at = world();
		says({ state: 'solution', suggestion: 'enough for everyone' });
		expect(await send(at, 'buy balls')).toEqual({
			ok: false,
			reason: 'not-a-need',
			kind: 'solution',
			suggestion: 'enough for everyone',
		});
		expect(kept(at)).toBeUndefined();
	});

	it('after two times of advice the student is not stopped', async () => {
		const at = world();
		says({ state: 'unclear' });
		expect(await send(at, 'hm', 1)).toMatchObject({ ok: false, reason: 'not-a-need' });
		expect(await send(at, 'hm', 2)).toMatchObject({ ok: true });
		expect(kept(at)).toMatchObject({ text: 'hm' });
	});

	it('a joke and bad language never go in, however often they are sent', async () => {
		const at = world();
		says({ state: 'joke', words: ['banana'] });
		expect(await send(at, 'banana banana', 9)).toEqual({
			ok: false,
			reason: 'joke',
			words: ['banana'],
		});
		says({ state: 'offensive', words: ['idiots'] });
		expect(await send(at, 'you idiots', 9)).toEqual({
			ok: false,
			reason: 'language',
			words: ['idiots'],
		});
		expect(kept(at)).toBeUndefined();
	});

	it('an AI that does not answer stops nobody', async () => {
		const at = world();
		jest.mocked(callLLM).mockRejectedValue(new Error('down'));
		expect(await send(at, 'to rest')).toMatchObject({ ok: true });
	});
});

describe('a proposal at the door', () => {
	it('a joke is not sent, so the teacher and the class never get it', async () => {
		const world = new RatingWorld(3);
		world.enter('groupProposal', 1, T0);
		says({ state: 'joke', words: ['goat'] });
		expect(await world.sends(1, 'a goat decides')).toEqual({
			ok: false,
			reason: 'joke',
			words: ['goat'],
		});
		expect(world.proposal(1)?.sent).toBeUndefined();
	});
});

describe('a comment on a classmate’s proposal', () => {
	/** The proposals pass the teacher's check; from then on the model is asked about comments. */
	const rating = async (): Promise<RatingWorld> => {
		modelSays(() => true);
		const world = await RatingWorld.rating(4);
		says({ state: 'ok' });

		return world;
	};
	const rated = async (): Promise<{ world: RatingWorld; key: string; uid: string }> => {
		const world = await rating();
		const key = world.ratingKey(1);
		await world.allRate(1, 0.5);
		const uid = world.students().find((one) => world.keys(one).includes(key)) ?? '';

		return { world, key, uid };
	};

	it('reaches the group without a name when it improves, and only that group', async () => {
		const { world, key, uid } = await rated();
		const press = { action: 'comment', key, text: ' say  who watches ' } as const;
		expect(await world.student(uid, press, T0 + READ)).toMatchObject({ ok: true });
		await world.openPart();
		expect(world.proposal(1)?.marks?.comments).toEqual(['say who watches']);
		expect(JSON.stringify(world.proposal(1)?.marks)).not.toContain(uid);
		expect(world.proposal(2)?.marks?.comments).toEqual([]);
	});

	it('is taken back with an empty text', async () => {
		const { world, key, uid } = await rated();
		await world.student(uid, { action: 'comment', key, text: 'x y' }, T0 + READ);
		await world.student(uid, { action: 'comment', key, text: ' ' }, T0 + READ);
		await world.openPart();
		expect(world.proposal(1)?.marks?.comments).toEqual([]);
	});

	it('is not taken when it is a joke, or when nobody could check it', async () => {
		const { world, key, uid } = await rated();
		const send = () => world.student(uid, { action: 'comment', key, text: 'ha' }, T0 + READ);
		says({ state: 'joke' });
		expect(await send()).toEqual({ ok: false, reason: 'joke' });
		jest.mocked(callLLM).mockRejectedValue(new Error('down'));
		expect(await send()).toEqual({ ok: false, reason: 'check-failed' });
		expect(world.hand(uid)?.comments).toBeUndefined();
	});

	it('comes after the face, for a proposal in hand, and not later than the first rating', async () => {
		const world = await rating();
		const [key] = world.keys('g1a');
		const send = (to = key) => world.student('g1a', { action: 'comment', key: to, text: 'ok' });
		expect(await send()).toEqual({ ok: false, reason: 'rate-first' });
		expect(await send('nothing')).toEqual({ ok: false, reason: 'not-in-hand' });
		await world.openPart();
		expect(await send()).toEqual({ ok: false, reason: 'not-now' });
	});
});
