import type {
	ClassNeedChoice,
	ClassNeedsGame,
	ClassNeedsStudentRequest,
	ClassNeedsTeacherRequest,
	ClassRawNeed,
} from '@freedi/shared-types';
import { CLASS_NEEDS_MAX, Role } from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { subscriptionDocId } from '../../classroomAccess';
import { mixNeeds } from '../ai/mixNeeds';
import type { MixNeedsInput } from '../ai/mixNeeds';
import { pause } from '../engine/pause';
import { needsStage } from '../fn_classNeedsStage';
import { needsStudent } from '../fn_classNeedsStudent';
import { needsTeacher } from '../fn_classNeedsTeacher';
import { countPoints } from '../pick/needChoices';
import { needTextOf } from '../rawNeeds/needText';
import { MAIN, NeedsWorld, STUDENT, T0, TEACHER } from './needsWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));
jest.mock('../../../config/openai-chat', () => ({ callLLM: jest.fn() }));
jest.mock('../../../fn_profanityChecker', () => ({ checkLanguage: jest.fn() }));
jest.mock('../engine/pause', () => ({ pause: jest.fn(async () => undefined) }));
jest.mock('../ai/mixNeeds', () => ({ mixNeeds: jest.fn() }));

const LOG = { call: 'mixNeeds', model: 'model', attempts: [{ outcome: 'valid' }], totalMs: 900 };

/** The first sentences become one need, the last stays out, the rest are a need each. */
const joinFirst =
	(together: number) =>
	async ({ rawNeeds }: MixNeedsInput) => {
		const ids = rawNeeds.map(({ rawId }) => rawId);
		const groups = [ids.slice(0, together), ...ids.slice(together, -1).map((id) => [id])];

		return {
			ok: true,
			needs: groups.map((rawIds, i) => ({
				text: `Class need ${i + 1}`,
				rawIds,
				languageUnchecked: i === 1,
			})),
			unassignedRawIds: ids.slice(-1),
			log: LOG,
		};
	};
const failed = (reason: string) => async () => ({
	ok: false,
	reason,
	log: { ...LOG, attempts: reason === 'no-raw-needs' ? [] : LOG.attempts },
});

const answers = (impl: unknown): void =>
	void jest.mocked(mixNeeds).mockImplementation(impl as never);
const speaks = (verdict: 'clean' | 'offensive' | 'unchecked'): void =>
	void jest.mocked(checkLanguage).mockResolvedValue(verdict);

type Without<R> = R extends { mainId: string } ? Omit<R, 'mainId'> : never;

class NeedsGameWorld extends NeedsWorld {
	constructor() {
		super();
		this.setGame({ groups: [{ tableId: 'm1--1', n: 1, nameIndex: 0, size: 3 }] });
	}

	join(uid: string): void {
		this.fake.seed(`statementsSubscribe/${subscriptionDocId(MAIN, uid)}`, {
			userId: uid,
			statementId: MAIN,
			role: Role.member,
			user: { uid, displayName: `Student ${uid}` },
			tableId: 'm1--1',
		});
	}

	raw(uid: string): ClassRawNeed | undefined {
		return this.fake.read(`classRawNeeds/${MAIN}--${uid}`) as unknown as ClassRawNeed | undefined;
	}

	wrote(uid: string, text: string, sentAt = T0): void {
		this.fake.seed(`classRawNeeds/${MAIN}--${uid}`, {
			mainId: MAIN,
			uid,
			tableId: 'm1--1',
			text,
			sentAt,
		});
	}

	writes(...texts: string[]): void {
		texts.forEach((text, i) => this.wrote(`u${i + 1}`, text, T0 + i));
	}

	picks(uid: string, ranked: string[], change: Partial<ClassNeedChoice> = {}): void {
		this.fake.seed(`classNeedChoices/${MAIN}--${uid}`, {
			mainId: MAIN,
			uid,
			ranked,
			needsVersion: this.game().needsVersion,
			updatedAt: T0,
			...change,
		});
	}

	teacher(req: Without<ClassNeedsTeacherRequest>, now = T0) {
		return needsTeacher(
			this.firestore,
			TEACHER,
			{ ...req, mainId: MAIN } as ClassNeedsTeacherRequest,
			() => now,
		);
	}

	student(req: Without<ClassNeedsStudentRequest>, now = T0, uid = STUDENT) {
		return needsStudent(
			this.firestore,
			uid,
			{ ...req, mainId: MAIN } as ClassNeedsStudentRequest,
			() => now,
		);
	}

	go(stepKey: string, now = T0) {
		return this.teacher(
			{ action: 'goTo', stepIndex: this.stepOf(stepKey), expectedSeq: this.game().seq },
			now,
		);
	}

	/** Every student sentence a client could read on the game doc would be a leak. */
	texts(): string[] {
		return this.game().needs.map(({ text }) => text);
	}
}

/** Five sentences are mixed into three needs, and the teacher looks at them. */
async function inReview(): Promise<NeedsGameWorld> {
	const world = new NeedsGameWorld();
	world.writes('rest', 'quiet', 'rest!', 'fair turns', 'pizza');
	answers(joinFirst(3));
	world.enter('needs', 1, T0);
	await world.go('needsPick');

	return world;
}

beforeEach(() => {
	jest.clearAllMocks();
	speaks('clean');
});

describe('a student sends a need', () => {
	const send = (world: NeedsGameWorld, text: unknown, now = T0) =>
		world.student({ action: 'sendNeed', text: text as string }, now);
	const writing = (): NeedsGameWorld => {
		const world = new NeedsGameWorld();
		world.join(STUDENT);
		world.enter('needs', 1, T0);

		return world;
	};

	it('keeps the last one they sent', async () => {
		const world = writing();
		await send(world, 'first');
		expect(await send(world, '  to rest\n a little ', T0 + 5)).toMatchObject({ ok: true });
		expect(world.raw(STUDENT)).toEqual({
			mainId: MAIN,
			uid: STUDENT,
			tableId: 'm1--1',
			text: 'to rest a little',
			sentAt: T0 + 5,
		});
	});

	it('refuses an empty one, a long one and bad language, which only the teacher sees', async () => {
		const world = writing();
		expect(await send(world, ' - ')).toEqual({ ok: false, reason: 'empty' });
		expect(await send(world, 'a'.repeat(201))).toEqual({ ok: false, reason: 'too-long' });
		expect(checkLanguage).not.toHaveBeenCalled();
		speaks('offensive');
		expect(await send(world, 'bad words')).toEqual({ ok: false, reason: 'language' });
		expect(world.raw(STUDENT)).toBeUndefined();
		const flags = [...world.fake.docs.entries()].filter(([path]) =>
			path.startsWith('classLanguageFlags/'),
		);
		expect(flags[0][1]).toMatchObject({ uid: STUDENT, kind: 'need', text: 'bad words' });
	});

	it('keeps a text nobody could check, and says so', async () => {
		const world = writing();
		speaks('unchecked');
		await send(world, 'to rest');
		expect(world.raw(STUDENT)).toMatchObject({ uncheckedAt: T0 });
	});

	it('takes a draft that comes a moment after the end, and none after that', async () => {
		const world = writing();
		world.enter('needsPick', 0, T0);
		expect(await send(world, 'a draft', T0 + 4_400)).toMatchObject({ ok: true });
		expect(await send(world, 'too late', T0 + 4_600)).toEqual({ ok: false, reason: 'not-now' });
		world.setGame({ needsState: 'proposed' });
		expect(await send(world, 'mixed already', T0)).toEqual({ ok: false, reason: 'not-now' });
	});

	it('leaves a sentence rewritten after the mix with the need it joined', async () => {
		const world = await inReview();
		world.join(STUDENT);
		world.fake.seed(`classRawNeeds/${MAIN}--${STUDENT}`, {
			...world.raw('u1'),
			uid: STUDENT,
			uncheckedAt: 3,
		});
		world.enter('needs', 1, T0);
		expect(await send(world, 'to rest more', T0 + 5)).toMatchObject({ ok: true });
		expect(world.raw(STUDENT)).toMatchObject({
			text: 'to rest more',
			classNeedId: 'n1',
			needsVersion: 1,
		});
		expect(world.raw(STUDENT)).not.toHaveProperty('uncheckedAt');
	});

	it('takes nothing from an outsider, or while the lesson stands', async () => {
		const world = writing();
		await expect(
			world.student({ action: 'sendNeed', text: 'hi' }, T0, 'stranger'),
		).rejects.toMatchObject({ code: 'permission-denied' });
		world.setGame({ status: 'paused' });
		expect(await send(world, 'to rest')).toEqual({ ok: false, reason: 'not-live' });
	});
});

describe('the mix', () => {
	it('waits for the last drafts, makes the needs and opens the review', async () => {
		const world = await inReview();
		expect(pause).toHaveBeenCalledWith(5_000);
		expect(world.at()).toBe('needsPick.review');
		expect(world.game()).toMatchObject({
			needsState: 'proposed',
			needsVersion: 1,
			mix: { status: 'done', rawCount: 5, attempt: 1, model: 'model', ms: 900 },
			needs: [
				{ needId: 'n1', text: 'Class need 1', sourceCount: 3 },
				{ needId: 'n2', text: 'Class need 2', sourceCount: 1, uncheckedAt: T0 },
			],
		});
		expect(world.raw('u3')).toMatchObject({ classNeedId: 'n1', needsVersion: 1 });
		expect(world.raw('u5')).toMatchObject({ needsVersion: 1 });
		expect(world.raw('u5')?.classNeedId).toBeUndefined();
	});

	it('gives the model no uid, and puts none on the game doc', async () => {
		const world = await inReview();
		expect(JSON.stringify(world.game())).not.toMatch(/u[1-5]\b|--u/);
		const log = [...world.fake.docs.keys()].filter((path) => path.includes('/server/'));
		expect(log).toHaveLength(1);
	});

	it('does not run the AI twice by itself, and leaves the class to the teacher', async () => {
		const world = new NeedsGameWorld();
		world.writes('rest', 'quiet');
		answers(failed('timeout'));
		await world.go('needsPick');
		expect(mixNeeds).toHaveBeenCalledTimes(1);
		expect(world.at()).toBe('needsPick.mixing');
		expect(world.game()).toMatchObject({
			work: { status: 'failed' },
			mix: { status: 'failed', rawCount: 2 },
			needsState: 'none',
		});
		expect(await world.go('groupProposal')).toEqual({ ok: false, reason: 'no-class-needs' });
	});

	it('throws away needs of a class that moved meanwhile', async () => {
		const world = new NeedsGameWorld();
		world.writes('rest', 'quiet', 'space');
		answers(async (input: MixNeedsInput) => {
			world.enter('side', 0, T0 + 1);

			return joinFirst(1)(input);
		});
		await world.go('needsPick');
		expect(world.at()).toBe('side.choose');
		expect(world.game()).toMatchObject({ needs: [], needsState: 'none', needsVersion: 0 });
	});

	it('mixes again only when she asks, with a new version', async () => {
		const world = await inReview();
		await world.go('needs');
		await world.go('needsPick');
		expect(world.at()).toBe('needsPick.review');
		expect(mixNeeds).toHaveBeenCalledTimes(1);
		expect(await world.teacher({ action: 'mixAgain' })).toMatchObject({ ok: true });
		expect(mixNeeds).toHaveBeenCalledTimes(2);
		expect(world.game()).toMatchObject({ needsState: 'proposed', needsVersion: 2 });
		expect(world.raw('u1')).toMatchObject({ classNeedId: 'n1', needsVersion: 2 });
		await world.go('side');
		expect(await world.teacher({ action: 'mixAgain' })).toEqual({ ok: false, reason: 'not-now' });
	});
});

describe('when the mix gives up', () => {
	const stuck = async (reason = 'invalid'): Promise<NeedsGameWorld> => {
		const world = new NeedsGameWorld();
		if (reason !== 'no-raw-needs') world.writes('rest', 'quiet', 'space');
		answers(failed(reason));
		await world.go('needsPick');

		return world;
	};

	it('her own pick becomes the needs, as they were written', async () => {
		const world = await stuck();
		const rawNeedIds = [`${MAIN}--u3`, `${MAIN}--u1`];
		expect(await world.teacher({ action: 'pickNeedsByHand', rawNeedIds })).toMatchObject({
			ok: true,
		});
		expect(world.at()).toBe('needsPick.review');
		expect(world.texts()).toEqual(['rest', 'space']);
		expect(world.game()).toMatchObject({ needsState: 'proposed', mix: { status: 'manual' } });
		expect(world.game().work).toBeUndefined();
		expect(world.raw('u3')).toMatchObject({ classNeedId: 'n2', needsVersion: 1 });
		expect(world.raw('u2')?.classNeedId).toBeUndefined();
		expect(await world.teacher({ action: 'pickNeedsByHand', rawNeedIds })).toEqual({
			ok: false,
			reason: 'not-now',
		});
	});

	it('refuses a pick of nothing, of another class or of too many', async () => {
		const world = await stuck();
		const pick = (rawNeedIds: string[]) => world.teacher({ action: 'pickNeedsByHand', rawNeedIds });
		await expect(pick([])).rejects.toMatchObject({ code: 'invalid-argument' });
		await expect(pick(['other--u1'])).rejects.toMatchObject({ code: 'invalid-argument' });
		const texts = Array.from({ length: 11 }, (_, i) => `need ${i}`);
		world.writes(...texts);
		expect(await pick(texts.map((_, i) => `${MAIN}--u${i + 1}`))).toEqual({
			ok: false,
			reason: 'needs-full',
		});
	});

	it('a class that wrote nothing gets more time to write', async () => {
		const world = await stuck('no-raw-needs');
		expect(world.game().mix).toMatchObject({ status: 'failed', rawCount: 0 });
		expect(await world.teacher({ action: 'writeMore' })).toMatchObject({ ok: true });
		expect(world.at()).toBe('needs.write');
		expect(world.game().clock.state).toBe('running');
		expect(await world.teacher({ action: 'writeMore' })).toEqual({ ok: false, reason: 'not-now' });
	});
});

describe('the teacher looks at the needs', () => {
	it('rewords one', async () => {
		const world = await inReview();
		const edit = (text: string, needId = 'n2') =>
			world.teacher({ action: 'editNeed', needId, text }, T0 + 9);
		expect(await edit(' To have  quiet ')).toMatchObject({ ok: true });
		expect(world.game().needs[1]).toEqual({
			needId: 'n2',
			text: 'To have quiet',
			sourceCount: 1,
			editedAt: T0 + 9,
		});
		expect(await edit('')).toEqual({ ok: false, reason: 'empty' });
		expect(await edit('word '.repeat(13))).toEqual({ ok: false, reason: 'too-long' });
		await expect(edit('fine', 'n9')).rejects.toMatchObject({ code: 'not-found' });
		jest.mocked(checkLanguage).mockRejectedValueOnce(new Error('down'));
		expect(await edit('Quiet')).toMatchObject({ ok: true });
		expect(world.game().needs[1]).toMatchObject({ text: 'Quiet', uncheckedAt: T0 + 9 });
		speaks('offensive');
		expect(await edit('bad')).toEqual({ ok: false, reason: 'language' });
	});

	it('takes a sentence out as its own need, with those who wrote the same', async () => {
		const world = await inReview();
		const split = (uid: string) =>
			world.teacher({ action: 'splitNeed', rawNeedId: `${MAIN}--${uid}` });
		expect(await split('u1')).toMatchObject({ ok: true });
		expect(world.game().needs).toMatchObject([
			{ needId: 'n1', sourceCount: 1 },
			{ needId: 'n2', sourceCount: 1 },
			{ needId: 'n3', text: 'rest', sourceCount: 2 },
		]);
		expect(world.raw('u3')).toMatchObject({ classNeedId: 'n3' });
		expect(world.raw('u2')).toMatchObject({ classNeedId: 'n1' });
		// Pressed twice, or the only sentence of its need.
		await split('u1');
		await split('u2');
		expect(world.game().needs).toHaveLength(3);
		// One that joined no need.
		await split('u5');
		expect(world.game().needs[3]).toMatchObject({ needId: 'n4', text: 'pizza' });
		await expect(split('stranger')).rejects.toMatchObject({ code: 'not-found' });
	});

	it('stops at twelve needs', async () => {
		const world = await inReview();
		const [need] = world.game().needs;
		world.setGame({
			needs: Array.from({ length: CLASS_NEEDS_MAX }, (_, i) => ({ ...need, needId: `n${i + 1}` })),
		});
		expect(await world.teacher({ action: 'splitNeed', rawNeedId: `${MAIN}--u1` })).toEqual({
			ok: false,
			reason: 'needs-full',
		});
	});

	it('changes nothing once the class picks', async () => {
		const world = await inReview();
		await world.teacher({ action: 'openPart', expectedSeq: world.game().seq });
		expect(world.at()).toBe('needsPick.pick');
		expect(world.game().needsState).toBe('open');
		const notNow = { ok: false, reason: 'not-now' };
		expect(await world.teacher({ action: 'editNeed', needId: 'n1', text: 'x' })).toEqual(notNow);
		expect(await world.teacher({ action: 'splitNeed', rawNeedId: `${MAIN}--u1` })).toEqual(notNow);
	});
});

describe('the pick', () => {
	const picking = async (): Promise<NeedsGameWorld> => {
		const world = await inReview();
		await world.teacher({ action: 'splitNeed', rawNeedId: `${MAIN}--u5` });
		await world.teacher({ action: 'openPart', expectedSeq: world.game().seq });

		return world;
	};
	const pointsOf = (game: ClassNeedsGame) => game.needs.map(({ points }) => points);

	it('counts the points when the class goes on, and freezes the needs', async () => {
		const world = await picking();
		world.picks('u1', ['n1', 'n2', 'n3']);
		world.picks('u2', ['n2']);
		world.picks('u3', ['n3', 'n9'], { needsVersion: 0 });
		// Who finished, and nothing of what anyone picked.
		expect(await needsStage(world.firestore, TEACHER, { mainId: MAIN })).toEqual({
			seq: world.game().seq,
			picking: 2,
			picked: 1,
			pickedUids: ['u1'],
			pickingUids: ['u1', 'u2'],
		});
		await world.go('groupProposal');
		expect(world.at()).toBe('groupProposal.round');
		expect(world.game().needsState).toBe('frozen');
		expect(pointsOf(world.game())).toEqual([2, 3.5, 1]);
	});

	it('writes no points when she came back to the pick meanwhile', async () => {
		const world = await inReview();
		world.setGame({ needsState: 'open' });
		await countPoints({ firestore: world.firestore, mainId: MAIN, now: T0 });
		expect(world.game().needs.some((need) => need.points !== undefined)).toBe(false);
	});

	it('gives every need one point when nobody picked', async () => {
		const world = await picking();
		await world.go('groupProposal');
		expect(pointsOf(world.game())).toEqual([1, 1, 1]);
	});

	it('opens at once when the class comes back, with the picks and without the points', async () => {
		const world = await picking();
		world.picks('u1', ['n1']);
		await world.go('groupProposal');
		await world.go('needsPick');
		expect(world.at()).toBe('needsPick.pick');
		expect(world.game().needsState).toBe('open');
		expect(pointsOf(world.game())).toEqual([undefined, undefined, undefined]);
		expect(mixNeeds).toHaveBeenCalledTimes(1);
	});

	it('tells nobody but the teacher', async () => {
		const world = await picking();
		await expect(needsStage(world.firestore, STUDENT, { mainId: MAIN })).rejects.toMatchObject({
			code: 'permission-denied',
		});
	});

	it('takes the needs of a latecomer, and counts them before the comparison', async () => {
		const world = await picking();
		world.picks('u1', ['n1']);
		await world.go('groupProposal');
		world.fake.seed(`statementsSubscribe/${subscriptionDocId(MAIN, 'late')}`, {
			userId: 'late',
			statementId: MAIN,
			role: Role.member,
			user: { uid: 'late', displayName: 'Student late' },
		});
		const ranked = ['n2', 'n2', 'n9', 'n1'];
		expect(await world.student({ action: 'lateJoin', side: 50, ranked }, T0, 'late')).toMatchObject(
			{ ok: true },
		);
		expect(world.fake.read(`classNeedChoices/${MAIN}--late`)).toMatchObject({
			ranked: ['n2', 'n1'],
			needsVersion: 1,
			late: true,
		});
		expect(pointsOf(world.game())).toEqual([2, 0, 0]);
		world.proposalsSent();
		await world.go('compare');
		expect(pointsOf(world.game())).toEqual([3.5, 2, 0]);
	});
});

describe('a sentence as a need', () => {
	it('is cut at a word when it does not fit a row', () => {
		expect(needTextOf('  to rest ')).toBe('to rest');
		const cut = needTextOf('seven letters '.repeat(10));
		expect(cut.length).toBeLessThanOrEqual(80);
		expect(cut).toMatch(/(seven|letters)…$/);
		expect(needTextOf('x'.repeat(90))).toHaveLength(80);
	});
});
