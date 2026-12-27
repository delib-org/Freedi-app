import { NEEDS_PEN_IDLE_MS, textBody } from '@freedi/shared-types';
import { callLLM } from '../../../config/openai-chat';
import { checkLanguage } from '../../../fn_profanityChecker';
import { GroupsWorld, tableOf } from './groupsWorld';
import { MAIN, T0 } from './needsWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));
jest.mock('../../../fn_profanityChecker', () => ({ checkLanguage: jest.fn() }));
jest.mock('../../../config/openai-chat', () => ({ callLLM: jest.fn() }));

const model = jest.mocked(callLLM);
const words = (count: number): string => Array.from({ length: count }, (_, i) => `w${i}`).join(' ');
const FIRST_ONLY = JSON.stringify({ n1: true, n2: false, n3: false, n4: false });
const COVERS_FIRST = { n1: 1, n2: 0, n3: 0, n4: 0 };

function writing(groups = 3): GroupsWorld {
	const world = new GroupsWorld(groups);
	world.enter('groupProposal', 1, T0);

	return world;
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(checkLanguage).mockResolvedValue('clean');
	model.mockResolvedValue(FIRST_ONLY);
});

describe('the pen of a group', () => {
	const claim = (world: GroupsWorld, uid: string, now = T0) =>
		world.student(uid, { action: 'claimPen', tableId: tableOf(1) }, now);

	it('opens the group’s proposal with the first claim', async () => {
		const world = writing();
		await claim(world, 'g1a');
		expect(world.proposal(1)).toEqual({
			mainId: MAIN,
			tableId: tableOf(1),
			draftAt: T0,
			draftBy: 'g1a',
		});
	});

	it('passes on once its holder saved nothing for a while, and keeps the draft', async () => {
		const world = writing();
		await claim(world, 'g1a');
		world.drafts(1, textBody('Half a plan'), { draftAt: T0 + 5_000 });
		expect(await claim(world, 'g1b', T0 + 5_000 + NEEDS_PEN_IDLE_MS - 1)).toEqual({
			ok: false,
			reason: 'pen-taken',
		});
		expect(await claim(world, 'g1b', T0 + 5_000 + NEEDS_PEN_IDLE_MS)).toMatchObject({ ok: true });
		expect(world.fake.read(`classTables/${tableOf(1)}`)?.writerUid).toBe('g1b');
		expect(world.proposal(1)?.draft).toEqual(textBody('Half a plan'));
	});

	it('is not held for ever by a phone whose clock runs ahead', async () => {
		const world = writing();
		await claim(world, 'g1a');
		world.drafts(1, textBody('x'), { draftAt: T0 + 9_999_999 });
		expect(await claim(world, 'g1b', T0 + 60_000)).toMatchObject({ ok: true });
	});
});

describe('the time with the pen', () => {
	const press = (
		world: GroupsWorld,
		action: 'claimPen' | 'passPen' | 'releasePen',
		uid: string,
		now: number,
	) => world.student(uid, { action, tableId: tableOf(1) }, now);
	const writer = (world: GroupsWorld) => world.fake.read(`classTables/${tableOf(1)}`)?.writerUid;
	const PEN_MS = 90_000;

	it('moves the pen to the next student, round the group, and keeps the text', async () => {
		const world = writing();
		await press(world, 'claimPen', 'g1a', T0 + 1_000);
		world.drafts(1, textBody('Half a plan'));
		for (const [turn, next] of ['g1b', 'g1c', 'g1a'].entries()) {
			const now = T0 + 1_000 + (turn + 1) * PEN_MS;
			expect(await press(world, 'passPen', 'g1b', now)).toMatchObject({ ok: true });
			expect(writer(world)).toBe(next);
			expect(world.proposal(1)).toMatchObject({
				draft: textBody('Half a plan'),
				draftBy: next,
				draftAt: now,
			});
		}
	});

	it('moves it once when all the phones of the group ask together', async () => {
		const world = writing();
		await press(world, 'claimPen', 'g1a', T0);
		await Promise.all(
			['g1a', 'g1b', 'g1c'].map((uid) => press(world, 'passPen', uid, T0 + PEN_MS)),
		);
		expect(writer(world)).toBe('g1b');
	});

	it('does not move it early, for a stranger, or when nobody holds it', async () => {
		const world = writing();
		await press(world, 'passPen', 'g1b', T0 + PEN_MS);
		expect(writer(world)).toBeUndefined();
		await press(world, 'claimPen', 'g1a', T0);
		await press(world, 'passPen', 'g1b', T0 + PEN_MS - 1_000);
		expect(writer(world)).toBe('g1a');
		await expect(press(world, 'passPen', 'g2a', T0 + PEN_MS)).rejects.toThrow();
		expect(writer(world)).toBe('g1a');
	});

	it('stands while the clock of the class is stopped', async () => {
		const world = writing();
		await press(world, 'claimPen', 'g1a', T0);
		await world.teacher({ action: 'stopClock' }, T0 + 10_000);
		await press(world, 'passPen', 'g1b', T0 + 2 * PEN_MS);
		expect(writer(world)).toBe('g1a');
	});

	it('has no end when the teacher set none', async () => {
		const world = writing();
		const { plan } = world.game();
		world.setGame({ plan: { ...plan, rules: { ...plan.rules, penSeconds: 0 } } });
		await press(world, 'claimPen', 'g1a', T0);
		await press(world, 'passPen', 'g1b', T0 + 2 * PEN_MS);
		expect(writer(world)).toBe('g1a');
	});
});

describe('checking a proposal', () => {
	const check = (world: GroupsWorld, text: string, uid = 'g1b') =>
		world.student(uid, { action: 'check', tableId: tableOf(1), body: textBody(text) });

	it('tells the whole group which needs the text answers, and sends nothing', async () => {
		const world = writing();
		expect(await check(world, ' Take   turns. ')).toMatchObject({
			ok: true,
			coverage: COVERS_FIRST,
		});
		expect(world.proposal(1)?.check).toMatchObject({
			body: textBody('Take turns.'),
			coverage: COVERS_FIRST,
			needsVersion: 1,
		});
		expect(world.proposal(1)?.sent).toBeUndefined();
	});

	it('asks the AI once for one text, also from another group', async () => {
		const world = writing();
		await check(world, 'Take turns.');
		await check(world, 'Take  turns');
		await world.student('g2a', {
			action: 'check',
			tableId: tableOf(2),
			body: textBody('Take turns'),
		});
		expect(model).toHaveBeenCalledTimes(1);
		expect(world.proposal(2)?.check?.coverage).toEqual(COVERS_FIRST);
	});

	it('keeps the newer answer when an older check answers after it', async () => {
		const world = writing();
		const at = (text: string, now: number) =>
			world.student('g1b', { action: 'check', tableId: tableOf(1), body: textBody(text) }, now);
		await at('Take turns by the clock', T0 + 20_000);
		expect(await at('Take turns', T0)).toMatchObject({ ok: true });
		expect(world.proposal(1)?.check).toMatchObject({
			body: textBody('Take turns by the clock'),
			checkedAt: T0 + 20_000,
		});
	});

	it('keeps the record of the call where no phone reads it, without a name', async () => {
		const world = writing();
		await check(world, 'Take turns');
		const [record] = world.fake.list(`classNeedsGames/${MAIN}/server`);
		expect(record).toMatchObject({ call: 'checkProposal', proposal: 'Take turns' });
		expect(JSON.stringify(record)).not.toMatch(/g1/);
	});

	it('says that no answer came when the AI gives none', async () => {
		const world = writing();
		model.mockResolvedValue('not json');
		expect(await check(world, 'Take turns')).toEqual({ ok: false, reason: 'check-failed' });
		expect(world.proposal(1)?.check).toBeUndefined();
	});

	it.each([
		['', 'empty'],
		[words(46), 'too-long'],
		['x'.repeat(601), 'too-long'],
	])('refuses a text that cannot be sent (%#)', async (text, reason) => {
		const world = writing();
		expect(await check(world, text)).toEqual({ ok: false, reason });
		expect(model).not.toHaveBeenCalled();
	});

	it('is for the group only, while it writes', async () => {
		const world = writing();
		await expect(check(world, 'Take turns', 'g2a')).rejects.toMatchObject({
			code: 'permission-denied',
		});
		world.enter('results', 1, T0);
		expect(await check(world, 'Take turns')).toEqual({ ok: false, reason: 'not-now' });
	});
});

describe('sending a proposal', () => {
	it('keeps 45 words as version 1, tells the class, and checks it afterwards', async () => {
		const world = writing();
		expect(await world.sends(1, words(45), T0 + 5)).toMatchObject({ ok: true });
		expect(world.proposal(1)?.sent).toMatchObject({
			body: textBody(words(45)),
			version: 1,
			sentAt: T0 + 5,
			sentBy: 'g1a',
		});
		expect(world.game().sent).toEqual({ [tableOf(1)]: { sentAt: T0 + 5, version: 1 } });
		expect(world.proposal(1)?.check?.coverage).toEqual(COVERS_FIRST);
	});

	it('counts a word joined by a maqaf once', async () => {
		const world = writing();
		expect(await world.sends(1, `${words(44)} בית־ספר`)).toMatchObject({ ok: true });
		expect(await world.sends(1, `${words(45)} בית־ספר`)).toEqual({
			ok: false,
			reason: 'too-long',
		});
	});

	it('takes an improved text as the next version, and the same text as nothing new', async () => {
		const world = writing();
		await world.sends(1, 'Take turns');
		await world.sends(1, 'Take turns.');
		expect(world.proposal(1)?.sent?.version).toBe(1);
		await world.sends(1, 'Take turns by the clock');
		expect(world.proposal(1)?.sent?.version).toBe(2);
		expect(world.game().sent?.[tableOf(1)].version).toBe(2);
	});

	it('keeps every group that sends at the same moment', async () => {
		const world = writing(4);
		await Promise.all([1, 2, 3, 4].map((n) => world.sends(n, `Plan ${n}`)));
		expect(Object.keys(world.game().sent ?? {})).toHaveLength(4);
	});

	it('goes through when the AI is down', async () => {
		const world = writing();
		model.mockRejectedValue(new Error('down'));
		expect(await world.sends(1, 'Take turns')).toMatchObject({ ok: true });
		expect(world.proposal(1)?.sent?.version).toBe(1);
	});

	it('refuses hurtful words, and shows them to the teacher only', async () => {
		const world = writing();
		jest.mocked(checkLanguage).mockResolvedValue('offensive');
		expect(await world.sends(1, 'Ugly words')).toEqual({ ok: false, reason: 'language' });
		expect(world.proposal(1)?.sent).toBeUndefined();
		expect(world.fake.list('classLanguageFlags')).toMatchObject([
			{ uid: 'g1a', kind: 'proposal', text: 'Ugly words' },
		]);
	});

	it('marks a text whose words nobody could check, until a checked one replaces it', async () => {
		const world = writing();
		jest.mocked(checkLanguage).mockResolvedValue('unchecked');
		await world.sends(1, 'Take turns', T0 + 1);
		expect(world.proposal(1)?.uncheckedAt).toBe(T0 + 1);
		jest.mocked(checkLanguage).mockResolvedValue('clean');
		await world.sends(1, 'Take turns by the clock');
		expect(world.proposal(1)?.uncheckedAt).toBeUndefined();
	});

	it('is refused when the class moved on during the language check', async () => {
		const world = writing();
		jest.mocked(checkLanguage).mockImplementation(async () => {
			world.enter('compare', 1, T0);

			return 'clean';
		});
		expect(await world.sends(1, 'Take turns')).toEqual({ ok: false, reason: 'not-now' });
		expect(world.proposal(1)?.sent).toBeUndefined();
	});
});

describe('the end of the writing', () => {
	it('takes the draft of a group that never sent, when it could have been sent', async () => {
		const world = writing(5);
		await world.sends(1, 'Sent plan');
		await world.sends(5, 'Another plan');
		world.drafts(1, textBody('Sent plan and more'));
		world.drafts(2, textBody('Only a draft'));
		world.drafts(3, textBody(words(46)));
		world.drafts(4, textBody('  '));
		await world.go('compare', T0 + 9);
		expect(world.proposal(1)?.sent).toMatchObject({ body: textBody('Sent plan'), version: 1 });
		expect(world.proposal(2)?.sent).toMatchObject({
			body: textBody('Only a draft'),
			sentBy: 'g2a',
			sentAt: T0 + 9,
		});
		for (const n of [3, 4]) expect(world.proposal(n)?.sent).toBeUndefined();
	});

	it('does not take a draft with hurtful words', async () => {
		const world = writing(4);
		for (const n of [1, 2, 3]) await world.sends(n, `Plan ${n}`);
		world.drafts(4, textBody('Ugly words'));
		jest.mocked(checkLanguage).mockResolvedValue('offensive');
		await world.go('compare');
		expect(world.proposal(4)?.sent).toBeUndefined();
		expect(world.fake.list('classLanguageFlags')).toMatchObject([{ uid: 'g4a' }]);
	});

	it('asks the AI again for what it did not answer before', async () => {
		const world = writing();
		model.mockRejectedValue(new Error('down'));
		for (const n of [1, 2, 3]) await world.sends(n, `Plan ${n}`);
		model.mockResolvedValue(FIRST_ONLY);
		await world.go('compare');
		for (const n of [1, 2, 3]) expect(world.proposal(n)?.check?.coverage).toEqual(COVERS_FIRST);
	});

	it('a class that comes back to its proposals goes on writing them', async () => {
		const world = writing();
		for (const n of [1, 2, 3]) await world.sends(n, `Plan ${n}`);
		await world.go('compare');
		await world.go('groupProposal');
		expect(world.at()).toBe('groupProposal.write');
	});
});
