import {
	CLASS_SEAT_CLAIMS_COLLECTION,
	NEEDS_REFUSAL,
	Role,
	classSeatClaimId,
	classSideId,
} from '@freedi/shared-types';
import type { ClassSeatClaim, ClassTable, StatementSubscription } from '@freedi/shared-types';
import { subscriptionDocId } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { countClassStudents } from '../../classStudentCount';
import { saveName } from '../../fn_classSaveName';
import { joinWithoutRegistration } from '../../registration/arrival';
import { resolveSeatClaim } from '../../registration/fn_classResolveSeatClaim';
import { DENIED_PAUSE_MS } from '../actions/askReturn';
import { GroupsWorld, tableOf } from './groupsWorld';
import { MAIN, T0, TEACHER } from './needsWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));

/** Names and the way back (spec 2.5): `g1a` lost the page and comes back on the phone `back`. */

const OLD = 'g1a';
const NEW = 'back';

class ReturnWorld extends GroupsWorld {
	constructor() {
		super(2);
		this.fake.seed(`statements/${MAIN}`, {
			...this.fake.read(`statements/${MAIN}`),
			statementSettings: {
				classGameKind: 'needs',
				lessonPlan: { steps: ['waiting'], stepIndex: 0, status: 'live' },
			},
		});
		this.join(TEACHER);
		this.patch(`statementsSubscribe/${subscriptionDocId(MAIN, TEACHER)}`, { role: Role.admin });
		this.join(NEW);
		this.enter('tables', 0, T0);
		// The deal of that part is done.
		this.setGame({ work: undefined, mix: undefined });
	}

	patch(path: string, change: Record<string, unknown>): void {
		this.fake.seed(path, { ...this.fake.read(path), ...change });
	}

	sub(uid: string): StatementSubscription {
		return this.fake.read(
			`statementsSubscribe/${subscriptionDocId(MAIN, uid)}`,
		) as unknown as StatementSubscription;
	}

	table(n: number): ClassTable {
		return this.fake.read(`classTables/${tableOf(n)}`) as unknown as ClassTable;
	}

	claim(uid: string): ClassSeatClaim | undefined {
		return this.fake.read(
			`${CLASS_SEAT_CLAIMS_COLLECTION}/${classSeatClaimId(uid, MAIN)}`,
		) as unknown as ClassSeatClaim | undefined;
	}

	ask(uid = NEW, name = `Student ${OLD}`, now = T0) {
		return this.student(uid, { action: 'askReturn', name }, now);
	}

	/** As the teacher's row presses it: the student it showed, and the name asked for. */
	resolve(
		approve: boolean,
		heldUid: string | null = OLD,
		requesterUid = NEW,
		by = TEACHER,
		now = T0,
		claimName = this.claim(requesterUid)?.fullName,
	) {
		return resolveSeatClaim(
			this.firestore,
			by,
			{
				mainId: MAIN,
				requesterUid,
				approve,
				...(heldUid ? { heldUid } : {}),
				...(claimName ? { claimName } : {}),
			},
			now,
		);
	}

	read(path: string): Record<string, unknown> | undefined {
		return this.fake.read(path);
	}
}

const OWN = ['classRawNeeds', 'classNeedChoices', 'classProposalRatings', 'classComparisons'];

async function expectReason(promise: Promise<unknown>, reason: string): Promise<void> {
	await expect(promise).rejects.toBeInstanceOf(ClassroomError);
	await expect(promise).rejects.toMatchObject({ reason });
}

describe('asking to return', () => {
	it('files one claim for the caller, with no seat and nothing about the class', async () => {
		const world = new ReturnWorld();
		expect(await world.ask()).toEqual({ ok: true, seq: world.game().seq });
		expect(await world.ask(NEW, 'Nobody At All')).toEqual({ ok: true, seq: world.game().seq });
		expect(world.claim(NEW)).toMatchObject({
			requesterUid: NEW,
			seatId: '',
			status: 'pending',
			fullName: 'Nobody At All',
		});
		expect(world.fake.list(CLASS_SEAT_CLAIMS_COLLECTION)).toHaveLength(1);
	});

	it('refuses a stranger, a seated student and an empty name', async () => {
		const world = new ReturnWorld();
		await expect(world.ask('stranger')).rejects.toBeInstanceOf(ClassroomError);
		expect(await world.ask('g2a')).toEqual({ ok: false, reason: NEEDS_REFUSAL.notNow });
		expect(await world.ask(NEW, '  ')).toEqual({ ok: false, reason: NEEDS_REFUSAL.empty });
		expect(world.fake.list(CLASS_SEAT_CLAIMS_COLLECTION)).toHaveLength(0);
	});

	it('holds back a denied phone for a minute, and then lets it ask again, same name too', async () => {
		const world = new ReturnWorld();
		await world.ask();
		await world.resolve(false);
		const soon = { ok: false, reason: NEEDS_REFUSAL.notNow };
		expect(await world.ask(NEW, `Student ${OLD}`, T0 + DENIED_PAUSE_MS - 1)).toEqual(soon);
		expect(await world.ask(NEW, 'Student g1b', T0 + 1)).toEqual(soon);
		expect(await world.ask(NEW, `Student ${OLD}`, T0 + DENIED_PAUSE_MS)).toMatchObject({
			ok: true,
		});
		expect(world.claim(NEW)).toMatchObject({ status: 'pending' });
		expect(world.fake.list(CLASS_SEAT_CLAIMS_COLLECTION)).toHaveLength(1);
	});

	it('is dropped once the student takes a name of their own, or joins as new', async () => {
		const named = new ReturnWorld();
		await named.ask();
		await saveName(named.firestore, NEW, { mainId: MAIN, name: 'Someone Else', change: true });
		expect(named.claim(NEW)).toBeUndefined();

		const late = new ReturnWorld();
		await late.ask();
		expect(await late.student(NEW, { action: 'lateJoin' })).toMatchObject({ ok: true });
		expect(late.claim(NEW)).toBeUndefined();
	});
});

describe('the approved return moves everything (spec 2.5)', () => {
	async function world(): Promise<ReturnWorld> {
		const it = new ReturnWorld();
		it.patch(`statementsSubscribe/${subscriptionDocId(MAIN, OLD)}`, {
			joinedStepKey: 'need',
			sidePickedAt: T0,
		});
		it.patch(`classTables/${tableOf(1)}`, {
			seatedAt: { [OLD]: T0 },
			spokenUids: [OLD],
			writerUid: OLD,
			pace: { visit: T0, partIndex: 0, spokenUids: [OLD], speakerUid: OLD, fromMs: 0 },
		});
		it.fake.seed(`classSides/${classSideId(MAIN, OLD)}`, { userId: OLD, mainId: MAIN, side: 9 });
		for (const name of OWN) {
			it.fake.seed(`${name}/${MAIN}--${OLD}`, { mainId: MAIN, uid: OLD, kept: 'old' });
			it.fake.seed(`${name}/${MAIN}--${NEW}`, { mainId: MAIN, uid: NEW, kept: 'new' });
		}
		it.fake.seed(`classGroupProposals/${tableOf(1)}`, {
			mainId: MAIN,
			tableId: tableOf(1),
			draftBy: OLD,
			sent: { sentBy: OLD, hash: 'h', version: 1 },
		});
		it.fake.seed('classOwnQuestions/q1', { mainId: MAIN, uid: OLD });
		it.fake.seed(`classAwayMarks/${MAIN}--${OLD}`, { mainId: MAIN, uid: OLD });
		await it.ask();
		expect(await it.resolve(true)).toEqual({ status: 'approved' });

		return it;
	}

	it('the name, the group, the joined step and the name claim', async () => {
		const it = await world();
		expect(it.sub(NEW)).toMatchObject({
			user: { displayName: `Student ${OLD}` },
			tableId: tableOf(1),
			joinedStepKey: 'need',
			sidePickedAt: T0,
		});
		expect(it.fake.list('classNameClaims')).toEqual([
			expect.objectContaining({ uid: NEW, mainId: MAIN }),
		]);
		expect(it.claim(NEW)).toMatchObject({ status: 'approved' });
	});

	it('the old identity leaves the group and is told the seat moved', async () => {
		const it = await world();
		expect(it.sub(OLD).seatMovedAt).toBe(T0);
		expect(it.sub(OLD).tableId).toBeUndefined();
		expect(
			await countClassStudents(it.firestore, MAIN, it.read(`statements/${MAIN}`) as never),
		).toBe(6);
	});

	it('the same place in the speaking order, the seat time, the pen and the turns', async () => {
		const it = await world();
		expect(it.table(1)).toMatchObject({
			memberUids: [NEW, 'g1b', 'g1c'],
			seatedAt: { [NEW]: T0 },
			spokenUids: [NEW],
			writerUid: NEW,
			pace: { spokenUids: [NEW], speakerUid: NEW },
		});
		expect(it.table(1).seatedAt?.[OLD]).toBeUndefined();
	});

	it('the side', async () => {
		const it = await world();
		expect(it.read(`classSides/${classSideId(MAIN, NEW)}`)).toMatchObject({ userId: NEW, side: 9 });
		expect(it.read(`classSides/${classSideId(MAIN, OLD)}`)).toBeUndefined();
	});

	it.each(OWN)('%s: the old one wins and the old id is gone', async (name) => {
		const it = await world();
		expect(it.read(`${name}/${MAIN}--${NEW}`)).toMatchObject({ uid: NEW, kept: 'old' });
		expect(it.read(`${name}/${MAIN}--${OLD}`)).toBeUndefined();
	});

	it('the rights on the proposal and the own questions, and no away mark stays', async () => {
		const it = await world();
		expect(it.proposal(1)).toMatchObject({ draftBy: NEW, sent: { sentBy: NEW, hash: 'h' } });
		expect(it.read('classOwnQuestions/q1')).toMatchObject({ uid: NEW });
		expect(it.read(`classAwayMarks/${MAIN}--${OLD}`)).toBeUndefined();
	});

	it('takes the newcomer out of the group they were seated in meanwhile', async () => {
		const it = new ReturnWorld();
		it.patch(`classTables/${tableOf(2)}`, { memberUids: ['g2a', 'g2b', 'g2c', NEW] });
		for (const [uid, since] of [
			[OLD, 1],
			[NEW, 2],
		] as const) {
			it.fake.seed(`classNeedsGames/${MAIN}/server/place--${uid}`, { uid, since });
		}
		expect(
			await it.teacher({ action: 'joinIdentities', fromUid: NEW, heldUid: OLD }),
		).toMatchObject({ ok: true });
		expect(it.table(1).memberUids).toEqual([NEW, 'g1b', 'g1c']);
		expect(it.table(2).memberUids).toEqual(['g2a', 'g2b', 'g2c']);
	});
});

describe('who may, and when', () => {
	it('only an admin of the lesson resolves or joins', async () => {
		const world = new ReturnWorld();
		await world.ask();
		await expect(world.resolve(true, OLD, NEW, 'g2a')).rejects.toBeInstanceOf(ClassroomError);
		await expect(world.resolve(true, OLD, NEW, NEW)).rejects.toBeInstanceOf(ClassroomError);
		expect(world.claim(NEW)).toMatchObject({ status: 'pending' });
		expect(world.sub(OLD).seatMovedAt).toBeUndefined();
	});

	it('two phones claim one name: approving one denies the other', async () => {
		const world = new ReturnWorld();
		world.join('other');
		await world.ask();
		await world.ask('other');
		await world.resolve(true);
		expect(world.claim('other')).toMatchObject({ status: 'denied' });
		await expectReason(world.resolve(true, OLD, 'other'), 'seat-claim-resolved');
		expect(world.table(1).memberUids).toContain(NEW);
		expect(world.table(1).memberUids).not.toContain('other');
	});

	it('asks her to pick when no one student has the name, and takes only a student of the game', async () => {
		const world = new ReturnWorld();
		await world.ask(NEW, 'Almost The Same');
		await expectReason(world.resolve(true, null), 'no-match');
		await expectReason(world.resolve(true, 'stranger'), 'no-match');
		await expectReason(world.resolve(true, TEACHER), 'no-match');
		await expectReason(world.resolve(true, NEW), 'no-match');
		await expect(world.resolve(true, OLD)).resolves.toEqual({ status: 'approved' });
	});

	it('never guesses who: a press names the student she was shown and the name asked for', async () => {
		const world = new ReturnWorld();
		await world.ask();
		await expectReason(world.resolve(true, null), 'no-match');
		await expectReason(world.resolve(true, OLD, NEW, TEACHER, T0, ''), 'no-match');
		expect(world.sub(OLD).seatMovedAt).toBeUndefined();
	});

	it('moves nobody when the request changed its name since she saw it', async () => {
		const world = new ReturnWorld();
		await world.ask();
		const seen = world.claim(NEW)?.fullName;
		await world.ask(NEW, 'Student g2a');
		await expectReason(world.resolve(true, OLD, NEW, TEACHER, T0, seen), 'no-match');
		expect(world.sub(OLD).seatMovedAt).toBeUndefined();
		expect(world.sub('g2a').seatMovedAt).toBeUndefined();
		expect(world.claim(NEW)).toMatchObject({ status: 'pending', fullName: 'Student g2a' });
	});

	it('waits while a mix or a deal runs, and keeps the claim', async () => {
		const world = new ReturnWorld();
		await world.ask();
		world.setGame({ work: { status: 'running' } as never });
		for (const [uid, since] of [
			[OLD, 1],
			[NEW, 2],
		] as const) {
			world.fake.seed(`classNeedsGames/${MAIN}/server/place--${uid}`, { uid, since });
		}
		await expectReason(world.resolve(true), 'not-now');
		expect(await world.teacher({ action: 'joinIdentities', fromUid: NEW, heldUid: OLD })).toEqual({
			ok: false,
			reason: NEEDS_REFUSAL.notNow,
		});
		expect(world.claim(NEW)).toMatchObject({ status: 'pending' });
		expect(world.sub(OLD).seatMovedAt).toBeUndefined();
	});
});

describe('two names, one student', () => {
	const NONE = { ok: false, reason: NEEDS_REFUSAL.noMatch };
	const place = (uid: string) => `classNeedsGames/${MAIN}/server/place--${uid}`;
	const join = (world: ReturnWorld, fromUid: string, heldUid: string) =>
		world.teacher({ action: 'joinIdentities', fromUid, heldUid });
	const takeName = (world: ReturnWorld, uid: string, name: string, now: number) =>
		saveName(world.firestore, uid, { mainId: MAIN, name, change: true }, () => now);
	const bothOrders = (a: string, b: string): [string, string][] => [
		[a, b],
		[b, a],
	];
	/** A phone that came in and has no name yet. */
	const open = (world: ReturnWorld, uid: string) =>
		world.fake.seed(`statementsSubscribe/${subscriptionDocId(MAIN, uid)}`, {
			userId: uid,
			statementId: MAIN,
			role: Role.member,
			user: { uid, displayName: '' },
		});

	it.each(bothOrders('first', 'second'))(
		'keeps who had the place first, whichever she opened (%s, %s)',
		async (fromUid, heldUid) => {
			const world = new ReturnWorld();
			open(world, 'first');
			open(world, 'second');
			await takeName(world, 'first', 'Dana', 10);
			await takeName(world, 'second', 'Dana2', 20);
			world.fake.seed(`classRawNeeds/${MAIN}--first`, { mainId: MAIN, uid: 'first', kept: 1 });
			expect(await join(world, fromUid, heldUid)).toMatchObject({ ok: true });
			expect(world.sub('second').user?.displayName).toBe('Dana');
			expect(world.sub('first').seatMovedAt).toBeDefined();
			expect(world.read(`classRawNeeds/${MAIN}--second`)).toMatchObject({ kept: 1 });
			for (const [a, b] of bothOrders(fromUid, heldUid)) {
				expect(await join(world, a, b)).toEqual(NONE);
			}
		},
	);

	it.each(bothOrders('a', 'b'))(
		'ping-pong: the phone that left and came in anew is the later one (%s, %s)',
		async (x, y) => {
			const world = new ReturnWorld();
			open(world, 'a');
			open(world, 'b');
			await takeName(world, 'a', 'Dana', 10);
			await world.ask('b', 'Dana');
			await world.resolve(true, 'a', 'b');
			await takeName(world, 'a', 'Dana2', 30);
			world.fake.seed(`classRawNeeds/${MAIN}--b`, { mainId: MAIN, uid: 'b', kept: 'original' });
			expect(await join(world, x === 'a' ? 'a' : 'b', y === 'a' ? 'a' : 'b')).toMatchObject({
				ok: true,
			});
			expect(world.sub('a').user?.displayName).toBe('Dana');
			expect(world.sub('b').seatMovedAt).toBeDefined();
			expect(world.read(`classRawNeeds/${MAIN}--a`)).toMatchObject({ kept: 'original' });
		},
	);

	it.each(bothOrders('spare', 'a'))(
		'a spare phone opened first and left nameless is still the later one (%s, %s)',
		async (x, y) => {
			const world = new ReturnWorld();
			open(world, 'spare');
			open(world, 'a');
			await takeName(world, 'a', 'Dana', 10);
			await takeName(world, 'spare', 'Dana2', 20);
			expect(await join(world, x, y)).toMatchObject({ ok: true });
			expect(world.sub('spare').user?.displayName).toBe('Dana');
			expect(world.sub('a').seatMovedAt).toBeDefined();
		},
	);

	it("a rename, the own or the teacher's, leaves the time", async () => {
		const world = new ReturnWorld();
		open(world, 'a');
		open(world, 'b');
		await takeName(world, 'a', 'Dana', 10);
		await takeName(world, 'b', 'Noa', 20);
		await takeName(world, 'a', 'Dana L', 30);
		await world.teacher({ action: 'renameStudent', uid: 'a', name: 'Dana K' });
		expect(world.read(place('a'))).toMatchObject({ since: 10 });
		await join(world, 'a', 'b');
		expect(world.sub('b').user?.displayName).toBe('Dana K');
	});

	it('a second return in a row carries the first time on', async () => {
		const world = new ReturnWorld();
		for (const uid of ['a', 'b', 'c', 'd']) open(world, uid);
		await takeName(world, 'a', 'Dana', 10);
		await takeName(world, 'd', 'Noa', 15);
		await world.ask('b', 'Dana');
		await world.resolve(true, 'a', 'b');
		await world.ask('c', 'Dana');
		await world.resolve(true, 'b', 'c');
		expect(world.read(place('c'))).toMatchObject({ since: 10 });
		expect(world.read(place('b'))).toBeUndefined();
		expect(world.read(place('a'))).toBeUndefined();
		await join(world, 'c', 'd');
		expect(world.sub('d').user?.displayName).toBe('Dana');
	});

	it.each([
		['neither has one', undefined, undefined],
		['one has none', 5, undefined],
		['they are the same', 5, 5],
	])('refuses, either way round, when %s', async (_, one, other) => {
		const world = new ReturnWorld();
		for (const [uid, since] of [
			[OLD, one],
			['g1b', other],
		] as const) {
			if (since !== undefined) world.fake.seed(place(uid), { uid, since });
		}
		for (const [a, b] of bothOrders(OLD, 'g1b')) expect(await join(world, a, b)).toEqual(NONE);
		expect(world.sub(OLD).seatMovedAt).toBeUndefined();
		expect(world.sub('g1b').seatMovedAt).toBeUndefined();
	});

	it('is written when somebody comes in by name, and not again', async () => {
		const world = new ReturnWorld();
		const connected = {
			main: { ...world.read(`statements/${MAIN}`), statementId: MAIN },
			registration: {},
			session: { settings: {}, tableAssignmentId: 'tables1' },
		} as never;
		await joinWithoutRegistration(world.firestore, connected, 'walker', 'Gil', 40);
		await joinWithoutRegistration(world.firestore, connected, 'walker', 'Gil', 90);
		expect(world.read(place('walker'))).toMatchObject({ since: 40 });
	});

	it('does not believe the time a phone wrote on itself', async () => {
		const world = new ReturnWorld();
		world.patch(`statementsSubscribe/${subscriptionDocId(MAIN, OLD)}`, { createdAt: 1 });
		world.patch(`statementsSubscribe/${subscriptionDocId(MAIN, 'g1b')}`, { createdAt: 2 });
		expect(await join(world, OLD, 'g1b')).toEqual(NONE);
	});
});

describe('fixing a name', () => {
	it('the student changes their own, unique as ever', async () => {
		const world = new ReturnWorld();
		const change = (name: string) =>
			saveName(world.firestore, OLD, { mainId: MAIN, name, change: true });
		await expect(change('Noa')).resolves.toEqual({ name: 'Noa' });
		await expectReason(change('student g1b'), 'name-taken');
		expect(world.sub(OLD).user?.displayName).toBe('Noa');
	});

	it('not while the lesson is paused', async () => {
		const world = new ReturnWorld();
		world.patch(`statements/${MAIN}`, {
			statementSettings: {
				classGameKind: 'needs',
				lessonPlan: { steps: ['waiting'], stepIndex: 0, status: 'paused' },
			},
		});
		await expectReason(
			saveName(world.firestore, OLD, { mainId: MAIN, name: 'Noa', change: true }),
			'not-live',
		);
	});

	it('the teacher fixes it; a taken, empty or unknown one is refused', async () => {
		const world = new ReturnWorld();
		const rename = (uid: string, name: string) =>
			world.teacher({ action: 'renameStudent', uid, name });
		expect(await rename(OLD, ' Noa  Levi ')).toMatchObject({ ok: true });
		expect(world.sub(OLD).user?.displayName).toBe('Noa Levi');
		expect(await rename('g1b', 'noa levi')).toEqual({ ok: false, reason: 'name-taken' });
		expect(await rename('g1b', ' ')).toEqual({ ok: false, reason: NEEDS_REFUSAL.empty });
		expect(await rename('stranger', 'Dan')).toEqual({ ok: false, reason: NEEDS_REFUSAL.noMatch });
	});
});

describe('no empty names', () => {
	it('are not seated, not counted, and refused as latecomers', async () => {
		const world = new ReturnWorld();
		world.patch(`statementsSubscribe/${subscriptionDocId(MAIN, NEW)}`, {
			user: { uid: NEW, displayName: ' ' },
		});
		expect(await world.student(NEW, { action: 'lateJoin' })).toEqual({
			ok: false,
			reason: NEEDS_REFUSAL.noName,
		});
		const lesson = world.read(`statements/${MAIN}`) as never;
		expect(await countClassStudents(world.firestore, MAIN, lesson)).toBe(6);
	});
});
