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
	const joined = (world: ReturnWorld, uid: string) =>
		`statementsSubscribe/${subscriptionDocId(MAIN, uid)}`;

	it.each([
		[OLD, NEW],
		[NEW, OLD],
	])('keeps who came in first, whichever she opened (%s, %s)', async (fromUid, heldUid) => {
		const world = new ReturnWorld();
		world.fake.seed(`classRawNeeds/${MAIN}--${OLD}`, { mainId: MAIN, uid: OLD, kept: 'old' });
		expect(await world.teacher({ action: 'joinIdentities', fromUid, heldUid })).toMatchObject({
			ok: true,
		});
		expect(world.sub(NEW).user?.displayName).toBe(`Student ${OLD}`);
		expect(world.sub(NEW).tableId).toBe(tableOf(1));
		expect(world.sub(OLD).seatMovedAt).toBeDefined();
		expect(world.read(`classRawNeeds/${MAIN}--${NEW}`)).toMatchObject({ kept: 'old' });
		// A second press, either way round, finds one of them gone and moves nothing.
		for (const [a, b] of [
			[fromUid, heldUid],
			[heldUid, fromUid],
		]) {
			expect(await world.teacher({ action: 'joinIdentities', fromUid: a, heldUid: b })).toEqual({
				ok: false,
				reason: NEEDS_REFUSAL.noMatch,
			});
		}
		expect(world.sub(NEW).tableId).toBe(tableOf(1));
	});

	it.each([
		['is missing', undefined],
		['is the same', 5],
	])('refuses when the time they came in %s', async (_, at) => {
		const world = new ReturnWorld();
		world.fake.setCreateTime(joined(world, OLD), 5);
		world.fake.setCreateTime(joined(world, NEW), at);
		expect(await world.teacher({ action: 'joinIdentities', fromUid: NEW, heldUid: OLD })).toEqual({
			ok: false,
			reason: NEEDS_REFUSAL.noMatch,
		});
		expect(world.sub(OLD).seatMovedAt).toBeUndefined();
	});

	it('does not believe the time a phone wrote on itself', async () => {
		const world = new ReturnWorld();
		world.patch(joined(world, NEW), { createdAt: 1 });
		world.patch(joined(world, OLD), { createdAt: 2 });
		await world.teacher({ action: 'joinIdentities', fromUid: OLD, heldUid: NEW });
		expect(world.sub(OLD).seatMovedAt).toBeDefined();
		expect(world.sub(NEW).seatMovedAt).toBeUndefined();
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
