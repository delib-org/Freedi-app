import type { ClassSeatClaim, ClassTable } from '@freedi/shared-types';
import { ClassroomError } from '../classroomErrors';
import { addNoDevice } from '../fn_classAddNoDevice';
import { arriveByName } from '../registration/fn_classArriveByName';
import { copySeating } from '../registration/fn_classCopySeating';
import { resolveSeatClaim } from '../registration/fn_classResolveSeatClaim';
import { FakeFirestore } from './fakeFirestore';
import {
	MAIN,
	NOW,
	REGISTRANTS,
	TEACHER,
	connectedRoom,
	ledgerOf,
	seedRegistration,
	subOf,
	tableAt,
} from './registrationFixture';

/** "It's me" asks the teacher before a seated student loses their seat (audit S1). */

const DANA = 'Dana Levi';

async function expectRefusal(
	promise: Promise<unknown>,
	code: string,
	reason?: string,
): Promise<void> {
	await expect(promise).rejects.toBeInstanceOf(ClassroomError);
	await expect(promise).rejects.toMatchObject(reason ? { code, reason } : { code });
}

async function copiedRoom(): Promise<FakeFirestore> {
	const fake = connectedRoom();
	await copySeating(fake.asFirestore(), TEACHER, { mainId: MAIN }, NOW);

	return fake;
}

const claimOf = (fake: FakeFirestore, uid: string): ClassSeatClaim | undefined =>
	fake.read(`classSeatClaims/${uid}--${MAIN}`) as unknown as ClassSeatClaim | undefined;

/** `victim` sits as Dana Levi; `attacker` presses "it's me". */
async function claimedRoom(): Promise<FakeFirestore> {
	const fake = await copiedRoom();
	const db = fake.asFirestore();
	await arriveByName(db, 'victim', { mainId: MAIN, fullName: DANA }, NOW);
	await arriveByName(
		db,
		'attacker',
		{ mainId: MAIN, fullName: DANA, answer: { kind: 'itsMe' } },
		NOW + 1,
	);

	return fake;
}

describe('"it\'s me" on a seat a device in the lesson holds', () => {
	it('files a pending request that holds only what the requester typed', async () => {
		const fake = await claimedRoom();
		const claim = claimOf(fake, 'attacker');

		expect(claim).toEqual({
			claimId: `attacker--${MAIN}`,
			mainId: MAIN,
			requesterUid: 'attacker',
			fullName: DANA,
			seatId: ledgerOf(fake, 'r1').seatId,
			status: 'pending',
			createdAt: NOW + 1,
			lastUpdate: NOW + 1,
		});
		expect(JSON.stringify(claim)).not.toMatch(/victim|r1|tableN|Water/);
		expect(ledgerOf(fake, 'r1').classUid).toBe('victim');
	});

	it('pressing again keeps the one request (no new createdAt)', async () => {
		const fake = await claimedRoom();
		const again = await arriveByName(
			fake.asFirestore(),
			'attacker',
			{ mainId: MAIN, fullName: DANA, answer: { kind: 'itsMe' } },
			NOW + 50,
		);

		expect(again).toEqual({ outcome: 'awaitingTeacher' });
		expect(claimOf(fake, 'attacker')?.createdAt).toBe(NOW + 1);
	});

	it('takes the seat at once when the device that held it left the lesson', async () => {
		const fake = await copiedRoom();
		const db = fake.asFirestore();
		await arriveByName(db, 'old-phone', { mainId: MAIN, fullName: DANA }, NOW);
		fake.docs.delete(`statementsSubscribe/old-phone--${MAIN}`);
		const result = await arriveByName(
			db,
			'new-phone',
			{ mainId: MAIN, fullName: DANA, answer: { kind: 'itsMe' } },
			NOW + 1,
		);

		expect(result).toMatchObject({ outcome: 'seated', tableN: 1 });
		expect(tableAt(fake, 1).memberUids).toContain('new-phone');
		expect(claimOf(fake, 'new-phone')).toBeUndefined();
	});

	it('asks the teacher too when the holder was removed (banned) from the lesson', async () => {
		const fake = await copiedRoom();
		const db = fake.asFirestore();
		await arriveByName(db, 'kicked', { mainId: MAIN, fullName: DANA }, NOW);
		fake.seed(`statementsSubscribe/kicked--${MAIN}`, { ...subOf(fake, 'kicked'), role: 'banned' });
		const result = await arriveByName(
			db,
			'kicked-new-device',
			{ mainId: MAIN, fullName: DANA, answer: { kind: 'itsMe' } },
			NOW + 1,
		);

		expect(result).toEqual({ outcome: 'awaitingTeacher' });
	});

	it('asks the teacher before taking a seat the teacher gave someone without a device', async () => {
		const fake = await copiedRoom();
		const seat = tableAt(fake, 2).reservedSeats?.find((s) => s.name === 'Yael Shir');
		await addNoDevice(fake.asFirestore(), TEACHER, { mainId: MAIN, n: 2, seatId: seat?.seatId });
		const db = fake.asFirestore();

		expect(await arriveByName(db, 'p', { mainId: MAIN, fullName: 'Yael Shir' })).toEqual({
			outcome: 'nameTaken',
		});
		expect(
			await arriveByName(db, 'p', {
				mainId: MAIN,
				fullName: 'Yael Shir',
				answer: { kind: 'itsMe' },
			}),
		).toEqual({ outcome: 'awaitingTeacher' });
		expect(tableAt(fake, 2).noDeviceMembers).toHaveLength(1);
	});

	it('a pick of a namesake seat another device holds asks the teacher too', async () => {
		const fake = connectedRoom();
		seedRegistration(fake, { contextStatementId: MAIN }, [
			...REGISTRANTS.slice(0, 4),
			{ uid: 'r5', fullName: 'dana levi' },
		]);
		const db = fake.asFirestore();
		await copySeating(db, TEACHER, { mainId: MAIN }, NOW);
		const seatId = ledgerOf(fake, 'r1').seatId;
		await arriveByName(
			db,
			'victim',
			{ mainId: MAIN, fullName: DANA, answer: { kind: 'pick', seatId } },
			NOW,
		);
		const result = await arriveByName(
			db,
			'attacker',
			{ mainId: MAIN, fullName: DANA, answer: { kind: 'pick', seatId } },
			NOW + 1,
		);

		expect(result).toEqual({ outcome: 'awaitingTeacher' });
		expect(tableAt(fake, 1).memberUids).toEqual(['victim']);
	});

	it('joining as someone else withdraws the request', async () => {
		const fake = await claimedRoom();
		await arriveByName(
			fake.asFirestore(),
			'attacker',
			{ mainId: MAIN, fullName: DANA, answer: { kind: 'someoneElse' } },
			NOW + 2,
		);

		expect(claimOf(fake, 'attacker')).toBeUndefined();
		await expectRefusal(
			resolveSeatClaim(fake.asFirestore(), TEACHER, {
				mainId: MAIN,
				requesterUid: 'attacker',
				approve: true,
			}),
			'failed-precondition',
			'seat-claim-resolved',
		);
	});
});

describe('classResolveSeatClaim (the teacher answers)', () => {
	it('approve moves the seat as the press used to, and the first device is told', async () => {
		const fake = await claimedRoom();
		const result = await resolveSeatClaim(
			fake.asFirestore(),
			TEACHER,
			{ mainId: MAIN, requesterUid: 'attacker', approve: true },
			NOW + 5,
		);

		expect(result).toEqual({ status: 'approved' });
		expect(tableAt(fake, 1).memberUids).toEqual(['attacker']);
		expect(subOf(fake, 'victim').seatMovedAt).toBe(NOW + 5);
		expect(subOf(fake, 'attacker')).toMatchObject({ user: { displayName: DANA } });
		expect(ledgerOf(fake, 'r1').classUid).toBe('attacker');
		expect(claimOf(fake, 'attacker')).toMatchObject({ status: 'approved', resolvedAt: NOW + 5 });
	});

	it('deny moves nobody', async () => {
		const fake = await claimedRoom();
		const result = await resolveSeatClaim(
			fake.asFirestore(),
			TEACHER,
			{ mainId: MAIN, requesterUid: 'attacker', approve: false },
			NOW + 5,
		);

		expect(result).toEqual({ status: 'denied' });
		expect(tableAt(fake, 1).memberUids).toEqual(['victim']);
		expect(subOf(fake, 'victim').seatMovedAt).toBeUndefined();
		expect(claimOf(fake, 'attacker')).toMatchObject({ status: 'denied' });
		await expectRefusal(
			resolveSeatClaim(fake.asFirestore(), TEACHER, {
				mainId: MAIN,
				requesterUid: 'attacker',
				approve: true,
			}),
			'failed-precondition',
			'seat-claim-resolved',
		);
	});

	it('approving one request denies the others for the same seat', async () => {
		const fake = await claimedRoom();
		const db = fake.asFirestore();
		await arriveByName(
			db,
			'second',
			{ mainId: MAIN, fullName: DANA, answer: { kind: 'itsMe' } },
			NOW + 2,
		);
		await resolveSeatClaim(db, TEACHER, { mainId: MAIN, requesterUid: 'second', approve: true });

		expect(claimOf(fake, 'attacker')).toMatchObject({ status: 'denied' });
		expect((tableAt(fake, 1) as ClassTable).memberUids).toEqual(['second']);
	});

	it('refuses anyone but the lesson teacher, the seated student included', async () => {
		const fake = await claimedRoom();
		for (const who of ['attacker', 'victim', 'stranger']) {
			await expectRefusal(
				resolveSeatClaim(fake.asFirestore(), who, {
					mainId: MAIN,
					requesterUid: 'attacker',
					approve: true,
				}),
				'permission-denied',
			);
		}
		expect(tableAt(fake, 1).memberUids).toEqual(['victim']);
	});

	it('refuses a malformed request', async () => {
		const fake = await claimedRoom();
		await expectRefusal(
			resolveSeatClaim(fake.asFirestore(), TEACHER, {
				mainId: MAIN,
				requesterUid: 'attacker',
			} as unknown as { mainId: string; requesterUid: string; approve: boolean }),
			'invalid-argument',
		);
	});
});
