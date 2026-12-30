import type {
	ClassNeedsStudentRequest,
	ClassNeedsTeacherRequest,
	ClassTable,
} from '@freedi/shared-types';
import {
	GROUPS_BY,
	Role,
	campOf,
	classSideId,
	groupsAreClosed,
	seatsLatecomers,
	textBody,
} from '@freedi/shared-types';
import { subscriptionDocId } from '../../classroomAccess';
import { needsStudent } from '../fn_classNeedsStudent';
import { needsTeacher } from '../fn_classNeedsTeacher';
import { runOwedWork } from '../engine/work';
import { handlerOf } from '../steps';
import { MAIN, NeedsWorld, T0, TEACHER } from './needsWorld';

jest.mock('../../../utils/errorHandling', () => ({
	...jest.requireActual('../../../utils/errorHandling'),
	logError: jest.fn(),
}));

/** A needs game whose students open the groups themselves, three to a group. */

const SIDES = [0, 100, 50, 25, 75];

class OpenWorld extends NeedsWorld {
	constructor(count: number, groupsBy: string = GROUPS_BY.students) {
		super();
		this.fake.serializeTransactions = true;
		const { plan } = this.game();
		this.setGame({ plan: { ...plan, rules: { ...plan.rules, groupsBy } } });
		for (let i = 1; i <= count; i++) this.join(`u${i}`, SIDES[i % SIDES.length]);
	}

	join(uid: string, side?: number): void {
		this.fake.seed(`statementsSubscribe/${subscriptionDocId(MAIN, uid)}`, {
			userId: uid,
			statementId: MAIN,
			role: Role.member,
			user: { uid, displayName: `Student ${uid}` },
		});
		if (side === undefined) return;
		this.fake.seed(`classSides/${classSideId(MAIN, uid)}`, {
			userId: uid,
			mainId: MAIN,
			side,
			camp: campOf(side),
		});
	}

	async dividing(now = T0): Promise<this> {
		this.enter('tables', 0, now);
		await this.work(now);

		return this;
	}

	work(now = T0) {
		return runOwedWork(this.firestore, this.game(), { now: () => now, handlers: handlerOf });
	}

	student(uid: string, request: Record<string, unknown>, now = T0) {
		return needsStudent(
			this.firestore,
			uid,
			{ ...request, mainId: MAIN } as unknown as ClassNeedsStudentRequest,
			() => now,
		);
	}

	open = (uid: string, now = T0) => this.student(uid, { action: 'openGroup' }, now);
	leave = (uid: string) => this.student(uid, { action: 'leaveGroup' });
	joinBy = (uid: string, groupCode: unknown, now = T0) =>
		this.student(uid, { action: 'joinGroup', groupCode }, now);
	joins = (uid: string, host: string, now = T0) => this.joinBy(uid, this.codeOf(host), now);

	press(request: Record<string, unknown>, now = T0) {
		return needsTeacher(
			this.firestore,
			TEACHER,
			{ ...request, mainId: MAIN } as unknown as ClassNeedsTeacherRequest,
			() => now,
		);
	}

	goTo(stepKey: string, now = T0) {
		return this.press(
			{ action: 'goTo', stepIndex: this.stepOf(stepKey), expectedSeq: this.game().seq },
			now,
		);
	}

	tables(): ClassTable[] {
		return (this.fake.list('classTables') as unknown as ClassTable[]).sort((a, b) => a.n - b.n);
	}

	tableOf(uid: string): ClassTable | undefined {
		return this.tables().find((table) => table.memberUids.includes(uid));
	}

	codeOf(uid: string): string {
		return this.tableOf(uid)?.groupCode ?? 'none';
	}

	sub(uid: string): Record<string, unknown> {
		return this.fake.read(`statementsSubscribe/${subscriptionDocId(MAIN, uid)}`) as Record<
			string,
			unknown
		>;
	}

	/** Who sits with whom, smallest first. */
	sizes(): number[] {
		return this.tables()
			.map(({ memberUids }) => memberUids.length)
			.sort();
	}

	/** A group of the first `size` of these students. */
	async group(uids: readonly string[]): Promise<void> {
		const [host, ...rest] = uids;
		await this.open(host);
		for (const uid of rest) await this.joins(uid, host);
	}
}

/** The tables, the subscriptions and the game doc tell one story, and the doc holds no code. */
function expectConsistent(world: OpenWorld): void {
	const tables = world.tables();
	for (const { tableId, memberUids, groupCode } of tables) {
		for (const uid of memberUids) expect(world.sub(uid).tableId).toBe(tableId);
		expect(memberUids.length).toBeGreaterThan(0);
		expect(groupCode).toMatch(/^\d{4}$/);
	}
	const seated = tables.flatMap(({ memberUids }) => memberUids);
	expect(new Set(seated).size).toBe(seated.length);
	expect(new Set(tables.map(({ groupCode }) => groupCode)).size).toBe(tables.length);
	expect(world.game().groups).toEqual(
		tables.map(({ tableId, n, nameIndex, memberUids }) => ({
			tableId,
			n,
			nameIndex,
			size: memberUids.length,
		})),
	);
	expect(JSON.stringify(world.game())).not.toContain('groupCode');
}

const ok = expect.objectContaining({ ok: true });
const refused = (reason: string) => ({ ok: false, reason });

describe('entering the dividing step', () => {
	it('seats nobody: the students open the groups', async () => {
		const world = await new OpenWorld(9).dividing();
		expect(world.tables()).toEqual([]);
		expect(world.game().groups).toEqual([]);
	});

	it('leaves a game the computer divides as it was: all seated, no code anywhere', async () => {
		const world = await new OpenWorld(9, GROUPS_BY.computer).dividing();
		expect(world.sizes()).toEqual([3, 3, 3]);
		expect(world.tables().every((table) => table.groupCode === undefined)).toBe(true);
		expect(await world.open('u1')).toEqual(refused('not-now'));
		expect(await world.joinBy('u1', '1234')).toEqual(refused('not-now'));
		expect(await world.leave('u1')).toEqual(refused('not-now'));
	});
});

describe('opening, joining and leaving', () => {
	it('opens a group with a name and a code, once', async () => {
		const world = await new OpenWorld(6).dividing();
		expect(await world.open('u1')).toEqual(ok);
		const code = world.codeOf('u1');
		expect(await world.open('u1')).toEqual(ok);
		expect(world.tables()).toHaveLength(1);
		expect(world.codeOf('u1')).toBe(code);
		await world.open('u2');
		const [first, second] = world.tables();
		expect(first.nameIndex).not.toBe(second.nameIndex);
		expectConsistent(world);
	});

	it('joins by the code, and joining again changes nothing', async () => {
		const world = await new OpenWorld(6).dividing();
		await world.open('u1');
		expect(await world.joins('u2', 'u1')).toEqual(ok);
		expect(await world.joins('u2', 'u1')).toEqual(ok);
		expect(world.tableOf('u1')?.memberUids).toEqual(['u1', 'u2']);
		expectConsistent(world);
	});

	it('moves a student to another group, and the emptied one is gone with its code', async () => {
		const world = await new OpenWorld(6).dividing();
		await world.open('u1');
		await world.open('u2');
		const dead = world.codeOf('u1');
		expect(await world.joins('u1', 'u2')).toEqual(ok);
		expect(world.tables()).toHaveLength(1);
		expect(await world.joinBy('u3', dead)).toEqual(refused('group-not-found'));
		expectConsistent(world);
	});

	it('gives a group that reuses a number a code of its own', async () => {
		const world = await new OpenWorld(6).dividing();
		await world.open('u1');
		const dead = world.codeOf('u1');
		await world.leave('u1');
		expect(world.tables()).toEqual([]);
		expect(world.sub('u1').tableId).toBeUndefined();
		expect(world.game().groups).toEqual([]);
		await world.open('u2');
		expect(world.tables()[0].tableId).toBe(`${MAIN}--1`);
		expect(world.codeOf('u2')).not.toBe(dead);
		expect(await world.joinBy('u3', dead)).toEqual(refused('group-not-found'));
	});

	it('leaving when in no group is fine', async () => {
		const world = await new OpenWorld(3).dividing();
		expect(await world.leave('u1')).toEqual(ok);
	});

	it.each(['0000x', '12', '', 1234, undefined])('finds no group for %p', async (code) => {
		const world = await new OpenWorld(3).dividing();
		await world.open('u1');
		expect(await world.joinBy('u2', code)).toEqual(refused('group-not-found'));
	});

	it('refuses a full group and leaves the student where they were', async () => {
		const world = await new OpenWorld(8).dividing();
		await world.group(['u1', 'u2', 'u3']);
		await world.group(['u4', 'u5']);
		expect(await world.joins('u4', 'u1')).toEqual(refused('group-full'));
		expect(await world.joins('u6', 'u1')).toEqual(refused('group-full'));
		expect(world.tableOf('u4')?.memberUids).toEqual(['u4', 'u5']);
		expectConsistent(world);
	});

	it('takes one more only when they are the last one and no group has a place', async () => {
		const world = await new OpenWorld(8).dividing();
		await world.group(['u1', 'u2', 'u3']);
		await world.group(['u4', 'u5', 'u6']);
		// two are still without a group: neither is the last
		expect(await world.joins('u7', 'u1')).toEqual(refused('group-full'));
		await world.open('u7');
		expect(await world.joins('u8', 'u1')).toEqual(refused('group-full'));
		await world.group(['u7']);
		const other = await new OpenWorld(7).dividing();
		await other.group(['u1', 'u2', 'u3']);
		await other.group(['u4', 'u5', 'u6']);
		expect(await other.joins('u7', 'u1')).toEqual(ok);
		expect(other.sizes()).toEqual([3, 4]);
		// never two over the size
		other.join('u8');
		expect(await other.joins('u8', 'u1')).toEqual(refused('group-full'));
		expectConsistent(other);
	});

	it('gives the last place to one of two phones that ask at once', async () => {
		const world = await new OpenWorld(6).dividing();
		await world.group(['u1', 'u2']);
		const answers = await Promise.all([world.joins('u3', 'u1'), world.joins('u4', 'u1')]);
		expect(answers).toEqual([ok, refused('group-full')]);
		expect(world.tableOf('u1')?.memberUids).toEqual(['u1', 'u2', 'u3']);
		expectConsistent(world);
	});

	it('takes thirty joins within twenty seconds', async () => {
		const world = await new OpenWorld(40).dividing();
		const hosts = Array.from({ length: 15 }, (_, i) => `u${i + 1}`);
		for (const host of hosts) await world.open(host);
		const joiners = Array.from({ length: 25 }, (_, i) => `u${i + 16}`);
		const extra = Array.from({ length: 5 }, (_, i) => `x${i}`);
		for (const uid of extra) world.join(uid);
		const answers = await Promise.all(
			[...joiners, ...extra].map((uid, i) =>
				world.joins(uid, hosts[i % hosts.length], T0 + (i * 20_000) / 30),
			),
		);
		expect(answers.every((answer) => answer.ok)).toBe(true);
		expect(world.sizes()).toEqual(Array(15).fill(3));
		expectConsistent(world);
	});

	it('is for members of the lesson', async () => {
		const world = await new OpenWorld(3).dividing();
		await expect(world.open('stranger')).rejects.toThrow('Join the lesson first');
		await expect(world.joinBy('stranger', '1234')).rejects.toThrow('Join the lesson first');
	});

	it('ends with the step, by the clock of the server, and waits while the game stands', async () => {
		const world = new OpenWorld(3);
		expect(await world.open('u1')).toEqual(refused('not-now'));
		await world.dividing();
		expect(await world.open('u1', T0 + 3_600_000)).toEqual(refused('not-now'));
		world.setGame({ status: 'paused' });
		expect(await world.open('u1')).toEqual(refused('not-live'));
		expect(world.tables()).toEqual([]);
	});

	it('is closed once a group wrote its proposal', async () => {
		const world = await new OpenWorld(6).dividing();
		await world.group(['u1', 'u2']);
		world.fake.seed(`classGroupProposals/${MAIN}--1`, {
			mainId: MAIN,
			tableId: `${MAIN}--1`,
			draft: textBody('x'),
		});
		expect(await world.open('u3')).toEqual(refused('groups-write'));
		expect(await world.leave('u2')).toEqual(refused('groups-write'));
	});

	it('calls nobody late while the groups are opened', async () => {
		const world = await new OpenWorld(6).dividing();
		await world.open('u1');
		expect(seatsLatecomers(world.game())).toBe(false);
		expect(await world.student('u2', { action: 'lateJoin', side: 10 })).toEqual(refused('not-now'));
		expect(world.tables()).toHaveLength(1);
	});
});

describe('the teacher in the middle', () => {
	it('moves a student; a group she empties is gone, and its code dies', async () => {
		const world = await new OpenWorld(6).dividing();
		await world.group(['u1', 'u2']);
		await world.open('u3');
		const dead = world.codeOf('u3');
		const toTableId = world.tableOf('u1')?.tableId ?? '';
		expect(await world.press({ action: 'moveStudent', uid: 'u3', toTableId })).toEqual(ok);
		expect(world.tables()).toHaveLength(1);
		expect(await world.joinBy('u4', dead)).toEqual(refused('group-not-found'));
		expectConsistent(world);
	});

	it('divides again from the start of the step, and the computer divides from then on', async () => {
		const world = await new OpenWorld(9).dividing();
		expect(await world.press({ action: 'seatAgain' })).toEqual(ok);
		expect(world.game().plan.rules.groupsBy).toBe(GROUPS_BY.computer);
		expect(world.sizes()).toEqual([3, 3, 3]);
		expect(world.tables().every((table) => table.groupCode === undefined)).toBe(true);
		expect(await world.open('u1')).toEqual(refused('not-now'));
	});

	it('divides again over the groups the students opened', async () => {
		const world = await new OpenWorld(6).dividing();
		await world.group(['u1', 'u2']);
		const dead = world.codeOf('u1');
		await world.press({ action: 'seatAgain' });
		expect(world.sizes()).toEqual([3, 3]);
		for (let i = 1; i <= 6; i++) {
			expect(world.sub(`u${i}`).tableId).toBe(world.tableOf(`u${i}`)?.tableId);
		}
		expect(await world.joinBy('u1', dead)).toEqual(refused('not-now'));
	});
});

describe('the end of the dividing step', () => {
	/** The teacher presses on: the step closes. */
	async function end(world: OpenWorld): Promise<void> {
		expect(await world.goTo('needs')).toEqual(ok);
	}

	const uidsOf = (count: number): string[] => Array.from({ length: count }, (_, i) => `u${i + 1}`);

	function expectAllSeated(world: OpenWorld, count: number): void {
		expect(
			world
				.tables()
				.flatMap(({ memberUids }) => memberUids)
				.sort(),
		).toEqual(uidsOf(count).sort());
		expectConsistent(world);
	}

	it('divides the whole class when nobody opened a group', async () => {
		const world = await new OpenWorld(9).dividing();
		await end(world);
		expect(world.sizes()).toEqual([3, 3, 3]);
		expectAllSeated(world, 9);
	});

	it('dissolves groups of one and fills the free places first', async () => {
		const world = await new OpenWorld(6).dividing();
		await world.group(['u1', 'u2']);
		await world.group(['u3', 'u4']);
		await world.open('u5');
		const dead = world.codeOf('u5');
		await end(world);
		expect(world.sizes()).toEqual([3, 3]);
		expect(world.tables().some((table) => table.groupCode === dead)).toBe(false);
		expectAllSeated(world, 6);
	});

	it('makes new groups of those who are still left, named apart', async () => {
		const world = await new OpenWorld(8).dividing();
		await world.group(['u1', 'u2', 'u3']);
		await world.group(['u4', 'u5', 'u6']);
		await end(world);
		expect(world.sizes()).toEqual([2, 3, 3]);
		expect(new Set(world.tables().map((table) => table.nameIndex)).size).toBe(3);
		expectAllSeated(world, 8);
	});

	it('adds a single one left to the smallest group', async () => {
		const world = await new OpenWorld(7).dividing();
		await world.group(['u1', 'u2', 'u3']);
		await world.group(['u4', 'u5', 'u6']);
		await end(world);
		expect(world.sizes()).toEqual([3, 4]);
		expectAllSeated(world, 7);
	});

	it('leaves nobody alone when everyone opened a group of their own', async () => {
		const world = await new OpenWorld(4).dividing();
		for (const uid of uidsOf(4)) await world.open(uid);
		await end(world);
		expect(world.sizes()).toEqual([2, 2]);
		expectAllSeated(world, 4);
	});

	it('keeps a class of one in a group, however often it closes', async () => {
		const world = await new OpenWorld(1).dividing();
		await world.open('u1');
		await end(world);
		const [first] = world.tables();
		await world.goTo('tables');
		await world.goTo('needs');
		expect(world.tables()).toEqual([expect.objectContaining({ nameIndex: first.nameIndex })]);
	});

	it('closes by the clock too, and calls nobody late until it has', async () => {
		const world = await new OpenWorld(6).dividing();
		await world.group(['u1', 'u2']);
		const later = T0 + 3_600_000;
		const nudge = { action: 'nudge', expectedSeq: world.game().seq };
		world.fake.serializeTransactions = true;
		expect(await world.student('u1', nudge, later)).toEqual(ok);
		expect(world.sizes()).toEqual([3, 3]);
		expectAllSeated(world, 6);
	});

	it('keeps the groups on a back move, with codes that work again', async () => {
		const world = await new OpenWorld(9).dividing();
		await end(world);
		const groups = world.tables().map(({ memberUids }) => memberUids);
		expect(await world.goTo('tables')).toEqual(ok);
		expect(world.tables().map(({ memberUids }) => memberUids)).toEqual(groups);
		expectConsistent(world);
		const [first] = world.tables();
		expect(await world.leave(first.memberUids[0])).toEqual(ok);
		expect(await world.joinBy(first.memberUids[0], first.groupCode)).toEqual(ok);
	});

	it('tells the phones the groups are closed when the class comes back after a pen was taken', async () => {
		const world = await new OpenWorld(6).dividing();
		await end(world);
		world.enter('groupProposal', 0, T0);
		const [first] = world.tables();
		const [writer] = first.memberUids;
		expect(await world.student(writer, { action: 'claimPen', tableId: first.tableId })).toEqual(ok);
		expect(await world.goTo('tables')).toEqual(ok);
		expect(world.game().sent).toBeUndefined();
		expect(await world.leave(writer)).toEqual(refused('groups-write'));
		expect(groupsAreClosed(world.game())).toBe(true);
		// Someone who comes in now is seated as a latecomer, not offered a group that refuses.
		world.join('u7', 50);
		expect(seatsLatecomers(world.game())).toBe(true);
		expect(await world.student('u7', { action: 'lateJoin', side: 50 })).toEqual(ok);
		expect(world.tableOf('u7')).toBeDefined();
	});

	it('dissolves nothing once a group has written', async () => {
		const world = await new OpenWorld(5).dividing();
		await world.group(['u1', 'u2', 'u3']);
		await world.open('u4');
		world.fake.seed(`classGroupProposals/${MAIN}--1`, { mainId: MAIN, tableId: `${MAIN}--1` });
		await end(world);
		expect(world.tableOf('u4')?.memberUids).toEqual(['u4', 'u5']);
	});
});
