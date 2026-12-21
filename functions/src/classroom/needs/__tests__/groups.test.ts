import type {
	ClassNeedsStudentRequest,
	ClassNeedsTeacherRequest,
	ClassTable,
} from '@freedi/shared-types';
import { GROUP_NAME_COUNT, Role, campOf, classSideId } from '@freedi/shared-types';
import { subscriptionDocId } from '../../classroomAccess';
import { needsStudent } from '../fn_classNeedsStudent';
import { needsTeacher } from '../fn_classNeedsTeacher';
import { runOwedWork } from '../engine/work';
import { goToStep } from '../engine/teacherMoves';
import { handlerOf } from '../steps';
import { seatClass } from '../seats/seatClass';
import { MAIN, NeedsWorld, T0, TEACHER } from './needsWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));

const sidePath = (uid: string): string => `classSides/${classSideId(MAIN, uid)}`;
const SIDES = [0, 100, 50, 25, 75];

class GroupWorld extends NeedsWorld {
	join(uid: string, side?: number, role: string = Role.member): void {
		this.fake.seed(`statementsSubscribe/${subscriptionDocId(MAIN, uid)}`, {
			userId: uid,
			statementId: MAIN,
			role,
			user: { uid, displayName: uid },
		});
		if (side === undefined) return;
		this.fake.seed(sidePath(uid), {
			userId: uid,
			mainId: MAIN,
			side,
			camp: campOf(side),
			lastUpdate: T0,
		});
	}

	/** `count` students, spread over the five stops of the slider. */
	fill(count: number): string[] {
		const uids = Array.from({ length: count }, (_, i) => `u${i + 1}`);
		uids.forEach((uid, i) => this.join(uid, SIDES[i % SIDES.length]));

		return uids;
	}

	async seat(now = T0): Promise<void> {
		this.enter('tables', 0, now);
		await runOwedWork(this.firestore, this.game(), { now: () => now, handlers: handlerOf });
	}

	all(collection: string): Record<string, unknown>[] {
		return [...this.fake.docs]
			.filter(([path]) => path.startsWith(`${collection}/`))
			.map(([, data]) => data as Record<string, unknown>);
	}

	tables(): ClassTable[] {
		return (this.all('classTables') as unknown as ClassTable[]).sort((a, b) => a.n - b.n);
	}

	tableOf(uid: string): ClassTable | undefined {
		return this.tables().find((table) => table.memberUids.includes(uid));
	}

	sub(uid: string): Record<string, unknown> {
		return this.fake.read(`statementsSubscribe/${subscriptionDocId(MAIN, uid)}`) as Record<
			string,
			unknown
		>;
	}

	ask(uid: string, request: Record<string, unknown>, now = T0) {
		return needsStudent(
			this.firestore,
			uid,
			{ ...request, mainId: MAIN } as unknown as ClassNeedsStudentRequest,
			() => now,
		);
	}

	press(request: Record<string, unknown>, now = T0, uid = TEACHER) {
		return needsTeacher(
			this.firestore,
			uid,
			{ ...request, mainId: MAIN } as unknown as ClassNeedsTeacherRequest,
			() => now,
		);
	}
}

/** Every seat is told the same way by the tables, the subscriptions and the game doc. */
function expectConsistent(world: GroupWorld, uids: readonly string[]): void {
	const tables = world.tables();
	expect(tables.flatMap(({ memberUids }) => memberUids).sort()).toEqual([...uids].sort());
	for (const uid of uids) expect(world.sub(uid).tableId).toBe(world.tableOf(uid)?.tableId);
	expect(world.game().groups).toEqual(
		tables.map(({ tableId, n, nameIndex, memberUids }) => ({
			tableId,
			n,
			nameIndex,
			size: memberUids.length,
		})),
	);
}

describe('seating the class', () => {
	it.each([
		[1, 1],
		[9, 3],
		[10, 4],
		[29, 10],
		[30, 10],
		[31, 11],
	])('%i students sit in %i groups, each with a name of its own', async (count, groups) => {
		const world = new GroupWorld();
		const uids = world.fill(count);
		await world.seat();
		const tables = world.tables();
		expect(tables).toHaveLength(groups);
		expectConsistent(world, uids);
		const names = tables.map(({ nameIndex }) => nameIndex ?? -1);
		expect(new Set(names).size).toBe(groups);
		expect(names.every((name) => name >= 0 && name < GROUP_NAME_COUNT)).toBe(true);
		const sizes = tables.map(({ memberUids }) => memberUids.length);
		expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
		expect(world.at()).toBe('tables.seat');
	});

	it('gives every group two sides when the class has enough of both', async () => {
		const world = new GroupWorld();
		world.fill(30);
		await world.seat();
		for (const { memberUids } of world.tables()) {
			const camps = memberUids.map(
				(uid) => (world.fake.read(sidePath(uid)) as { camp: string }).camp,
			);
			expect(camps).toEqual(expect.arrayContaining(['a', 'b']));
		}
	});

	it('leaves out the teacher, and writes nobody a side where a client reads', async () => {
		const world = new GroupWorld();
		const uids = world.fill(10);
		world.join(TEACHER, 0, Role.admin);
		await world.seat();
		expectConsistent(world, uids);
		const readable = JSON.stringify([
			world.all('classTables'),
			world.all('statementsSubscribe'),
			world.game().groups,
		]);
		for (const word of ['camp', 'bucket', 'strength', '"side"']) {
			expect(readable).not.toContain(word);
		}
		expect(world.fake.read(`classSideLocks/${MAIN}`)).toBeDefined();
	});

	it('moves nobody when it runs again, and seats who came in between', async () => {
		const world = new GroupWorld();
		const uids = world.fill(10);
		await world.seat();
		const before = world.tables().map(({ memberUids }) => memberUids);
		await seatClass(world.firestore, world.game(), { now: T0 + 1 });
		expect(world.tables().map(({ memberUids }) => memberUids)).toEqual(before);
		world.join('late');
		await goToStep(world.firestore, MAIN, world.stepOf('needs'), world.game().seq, T0 + 5_000);
		await runOwedWork(world.firestore, world.game(), {
			now: () => T0 + 6_000,
			handlers: handlerOf,
		});
		expectConsistent(world, [...uids, 'late']);
		expect(world.tableOf('late')?.memberUids.at(-1)).toBe('late');
		expect(world.sub('late').joinedStepKey).toBe('needs');
	});

	it('keeps the groups when the class goes back', async () => {
		const world = new GroupWorld();
		world.fill(9);
		await world.seat();
		const { groups } = world.game();
		await world.press({ action: 'goTo', stepIndex: 2, expectedSeq: world.game().seq });
		await world.seat(T0 + 9_000);
		expect(world.game().groups).toEqual(groups);
	});

	it('refuses the steps that need groups while there are none', async () => {
		const world = new GroupWorld();
		for (const key of ['needs', 'needsPick', 'groupProposal', 'compare', 'results']) {
			expect(
				await world.press({ action: 'goTo', stepIndex: world.stepOf(key), expectedSeq: 0 }),
			).toEqual({ ok: false, reason: 'no-groups' });
		}
		world.fill(3);
		await world.seat();
		expect(
			await world.press({
				action: 'goTo',
				stepIndex: world.stepOf('needs'),
				expectedSeq: world.game().seq,
			}),
		).toMatchObject({ ok: true });
	});
});

describe('dividing again', () => {
	it('deals new groups at the seating step, until a group writes', async () => {
		const world = new GroupWorld();
		const uids = world.fill(10);
		await world.seat();
		expect(await world.press({ action: 'seatAgain' })).toMatchObject({ ok: true });
		expectConsistent(world, uids);
		world.fake.seed('classGroupProposals/x', { mainId: MAIN, tableId: 'm1--1' });
		const { groups } = world.game();
		expect(await world.press({ action: 'seatAgain' })).toEqual({
			ok: false,
			reason: 'groups-write',
		});
		expect(world.game().groups).toEqual(groups);
	});

	it('is refused at any other step, and to a student', async () => {
		const world = new GroupWorld();
		world.fill(6);
		await world.seat();
		world.enter('needs', 0, T0);
		expect(await world.press({ action: 'seatAgain' })).toEqual({ ok: false, reason: 'not-now' });
		await expect(world.press({ action: 'seatAgain' }, T0, 'u1')).rejects.toMatchObject({
			code: 'permission-denied',
		});
	});
});

describe('a latecomer', () => {
	const seated = async (count: number): Promise<GroupWorld> => {
		const world = new GroupWorld();
		world.fill(count);
		await world.seat();
		world.enter('needs', 0, T0 + 1_000);

		return world;
	};

	it('keeps their side, and sits last in a small group that lacks it', async () => {
		const world = await seated(5);
		world.join('late');
		expect(await world.ask('late', { action: 'lateJoin', side: 100 }, T0 + 9_000)).toMatchObject({
			ok: true,
		});
		const table = world.tableOf('late');
		expect(table?.memberUids.at(-1)).toBe('late');
		expect(table?.seatedAt).toEqual({ late: T0 + 9_000 });
		expect(world.fake.read(sidePath('late'))).toMatchObject({ side: 100, camp: 'b' });
		expect(world.sub('late')).toMatchObject({ joinedStepKey: 'needs', sidePickedAt: T0 + 9_000 });
		expect(JSON.stringify([table, world.sub('late')])).not.toContain('camp');
		expectConsistent(world, ['u1', 'u2', 'u3', 'u4', 'u5', 'late']);
	});

	it('asks twice and stays where they sit', async () => {
		const world = await seated(6);
		world.join('late');
		await world.ask('late', { action: 'lateJoin', side: 0 }, T0 + 9_000);
		const tables = world.tables();
		await world.ask('late', { action: 'lateJoin', side: 100 }, T0 + 12_000);
		expect(world.tables()).toEqual(tables);
		expect(world.fake.read(sidePath('late'))).toMatchObject({ side: 0 });
	});

	it('ten who come together fill the groups by one, then open new ones', async () => {
		const world = await seated(6);
		world.fake.serializeTransactions = true;
		const late = Array.from({ length: 10 }, (_, i) => `late${i}`);
		for (const uid of late) world.join(uid);
		await Promise.all(
			late.map((uid, i) => world.ask(uid, { action: 'lateJoin', side: SIDES[i % 5] }, T0 + i)),
		);
		expectConsistent(world, ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', ...late]);
		const tables = world.tables();
		expect(Math.max(...tables.map(({ memberUids }) => memberUids.length))).toBe(4);
		expect(new Set(tables.map(({ nameIndex }) => nameIndex)).size).toBe(tables.length);
	});

	it('is seated also in a class where nobody was', async () => {
		const world = new GroupWorld();
		world.enter('needs', 0, T0);
		world.join('late');
		expect(await world.ask('late', { action: 'lateJoin' })).toMatchObject({ ok: true });
		expectConsistent(world, ['late']);
	});

	it('waits while the class is not divided, at the results and while the game stands', async () => {
		const world = new GroupWorld();
		world.join('late');
		for (const step of ['side', 'tables', 'results']) {
			world.enter(step, 0, T0);
			expect(await world.ask('late', { action: 'lateJoin' })).toEqual({
				ok: false,
				reason: 'not-now',
			});
		}
		world.enter('needs', 0, T0);
		world.setGame({ status: 'paused' });
		expect(await world.ask('late', { action: 'lateJoin' })).toEqual({
			ok: false,
			reason: 'not-live',
		});
	});

	it('refuses a stranger, the teacher, and an answer that is not on the slider', async () => {
		const world = await seated(3);
		world.join(TEACHER, undefined, Role.admin);
		for (const uid of ['stranger', TEACHER]) {
			await expect(world.ask(uid, { action: 'lateJoin' })).rejects.toMatchObject({
				code: 'permission-denied',
			});
		}
		world.join('late');
		for (const side of [-1, 101, Number.NaN, 'a']) {
			await expect(world.ask('late', { action: 'lateJoin', side })).rejects.toMatchObject({
				code: 'invalid-argument',
			});
		}
	});
});

describe('moving a student', () => {
	it('takes them out of one group, last into the other, and leaves the pen behind', async () => {
		const world = new GroupWorld();
		const uids = world.fill(6);
		await world.seat();
		const from = world.tableOf('u1') as ClassTable;
		const to = world.tables().find(({ n }) => n !== from.n) as ClassTable;
		world.fake.seed(`classTables/${from.tableId}`, { ...from, writerUid: 'u1' });
		expect(
			await world.press({ action: 'moveStudent', uid: 'u1', toTableId: to.tableId }, T0 + 7_000),
		).toMatchObject({ ok: true });
		expectConsistent(world, uids);
		expect(world.tableOf('u1')).toMatchObject({ n: to.n, seatedAt: { u1: T0 + 7_000 } });
		expect(world.tableOf('u1')?.memberUids.at(-1)).toBe('u1');
		expect(world.tables().find(({ n }) => n === from.n)?.writerUid).toBeUndefined();
	});

	it('seats a student who has no group, also while the game is paused, not once it ended', async () => {
		const world = new GroupWorld();
		world.fill(3);
		await world.seat();
		world.join('late');
		const move = { action: 'moveStudent', uid: 'late', toTableId: world.tables()[0].tableId };
		world.setGame({ status: 'ended' });
		expect(await world.press(move)).toEqual({ ok: false, reason: 'not-live' });
		world.setGame({ status: 'paused' });
		expect(await world.press(move)).toMatchObject({ ok: true });
		expectConsistent(world, ['u1', 'u2', 'u3', 'late']);
	});

	it('refuses a group or a student that is not in this game', async () => {
		const world = new GroupWorld();
		world.fill(3);
		await world.seat();
		const toTableId = world.tables()[0].tableId;
		for (const move of [
			{ uid: 'u1', toTableId: 'other--1' },
			{ uid: 'nobody', toTableId },
		]) {
			await expect(world.press({ action: 'moveStudent', ...move })).rejects.toMatchObject({
				code: 'not-found',
			});
		}
	});
});

describe('the pen', () => {
	const writing = async (): Promise<{ world: GroupWorld; tableId: string }> => {
		const world = new GroupWorld();
		world.fill(3);
		await world.seat();
		world.enter('groupProposal', 0, T0);

		return { world, tableId: world.tables()[0].tableId };
	};

	it('goes to one member, who alone gives it back; the teacher can free it', async () => {
		const { world, tableId } = await writing();
		world.fake.serializeTransactions = true;
		const answers = await Promise.all(
			['u1', 'u2'].map((uid) => world.ask(uid, { action: 'claimPen', tableId })),
		);
		expect(answers).toEqual([
			expect.objectContaining({ ok: true }),
			{ ok: false, reason: 'pen-taken' },
		]);
		await world.ask('u2', { action: 'releasePen', tableId });
		expect(world.tables()[0].writerUid).toBe('u1');
		await world.ask('u1', { action: 'releasePen', tableId });
		expect(world.tables()[0].writerUid).toBeUndefined();
		await world.ask('u2', { action: 'claimPen', tableId });
		await world.press({ action: 'freePen', tableId });
		expect(world.tables()[0].writerUid).toBeUndefined();
	});

	it('is not for strangers, not for another lesson, and only while groups write', async () => {
		const { world, tableId } = await writing();
		await expect(world.ask('x', { action: 'claimPen', tableId })).rejects.toMatchObject({
			code: 'permission-denied',
		});
		world.fake.seed('classTables/other--1', { mainId: 'other', memberUids: ['u1'] });
		await expect(
			world.ask('u1', { action: 'claimPen', tableId: 'other--1' }),
		).rejects.toMatchObject({ code: 'not-found' });
		world.enter('needs', 0, T0);
		expect(await world.ask('u1', { action: 'claimPen', tableId })).toEqual({
			ok: false,
			reason: 'not-now',
		});
	});
});
