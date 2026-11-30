import type { ClassSeatClaim } from '@freedi/shared-types';
import { arriveByName } from '../registration/fn_classArriveByName';
import { copySeating } from '../registration/fn_classCopySeating';
import type { FakeFirestore } from './fakeFirestore';
import { MAIN, NOW, TEACHER, connectedRoom, ledgerOf } from './registrationFixture';

/**
 * Class pentest M-1: one device may hold one seat per lesson. A stranger used to
 * seat itself under every name on the class list and learn each table and topic.
 */

async function copiedRoom(): Promise<FakeFirestore> {
	const fake = connectedRoom();
	await copySeating(fake.asFirestore(), TEACHER, { mainId: MAIN }, NOW);

	return fake;
}

const claimOf = (fake: FakeFirestore, uid: string): ClassSeatClaim | undefined =>
	fake.read(`classSeatClaims/${uid}--${MAIN}`) as unknown as ClassSeatClaim | undefined;

describe('seat takeover by name (M-1)', () => {
	it('the first name seats the device; a second, different name goes to the teacher', async () => {
		const fake = await copiedRoom();
		const db = fake.asFirestore();
		const first = await arriveByName(db, 'stranger', { mainId: MAIN, fullName: 'Dana Levi' }, NOW);
		const second = await arriveByName(
			db,
			'stranger',
			{ mainId: MAIN, fullName: 'Avi Cohen' },
			NOW + 1,
		);

		expect(first.outcome).toBe('seated');
		expect(second).toEqual({ outcome: 'awaitingTeacher' });
		expect(ledgerOf(fake, 'r2').classUid).toBeUndefined();
		expect(claimOf(fake, 'stranger')).toMatchObject({ status: 'pending', fullName: 'Avi Cohen' });
	});

	it('reveals no table or topic in the second answer', async () => {
		const fake = await copiedRoom();
		const db = fake.asFirestore();
		await arriveByName(db, 'stranger', { mainId: MAIN, fullName: 'Dana Levi' }, NOW);
		const second = await arriveByName(
			db,
			'stranger',
			{ mainId: MAIN, fullName: 'Yael Shir' },
			NOW + 1,
		);

		expect(Object.keys(second)).toEqual(['outcome']);
	});

	it('the real student then seats at once, with no teacher round', async () => {
		const fake = await copiedRoom();
		const db = fake.asFirestore();
		await arriveByName(db, 'stranger', { mainId: MAIN, fullName: 'Dana Levi' }, NOW);
		await arriveByName(db, 'stranger', { mainId: MAIN, fullName: 'Avi Cohen' }, NOW + 1);
		const real = await arriveByName(
			db,
			'avi-phone',
			{ mainId: MAIN, fullName: 'Avi Cohen' },
			NOW + 2,
		);

		expect(real.outcome).toBe('seated');
		expect(ledgerOf(fake, 'r2').classUid).toBe('avi-phone');
	});

	it('typing the same name again is not a second seat', async () => {
		const fake = await copiedRoom();
		const db = fake.asFirestore();
		await arriveByName(db, 'dana-phone', { mainId: MAIN, fullName: 'Dana Levi' }, NOW);
		const again = await arriveByName(
			db,
			'dana-phone',
			{ mainId: MAIN, fullName: 'Dana Levi' },
			NOW + 1,
		);

		expect(again.outcome).toBe('seated');
		expect(claimOf(fake, 'dana-phone')).toBeUndefined();
	});

	it('honest students on separate devices each take their own seat', async () => {
		const fake = await copiedRoom();
		const db = fake.asFirestore();
		const names = ['Dana Levi', 'Avi Cohen', 'Noa Bar'];
		const outcomes = [];
		for (const [i, fullName] of names.entries()) {
			outcomes.push(
				(await arriveByName(db, `phone${i}`, { mainId: MAIN, fullName }, NOW + i)).outcome,
			);
		}

		expect(outcomes).toEqual(['seated', 'seated', 'seated']);
	});

	it('two parallel calls from one device with different names seat at most one', async () => {
		const fake = await copiedRoom();
		// The check runs inside the transaction; the fake must give Firestore's serializable isolation.
		fake.serializeTransactions = true;
		const db = fake.asFirestore();
		const results = await Promise.all([
			arriveByName(db, 'stranger', { mainId: MAIN, fullName: 'Dana Levi' }, NOW),
			arriveByName(db, 'stranger', { mainId: MAIN, fullName: 'Avi Cohen' }, NOW),
		]);

		const seated = results.filter((r) => r.outcome === 'seated');
		expect(seated.length).toBeLessThanOrEqual(1);
		const held = ['r1', 'r2'].filter((r) => ledgerOf(fake, r).classUid === 'stranger');
		expect(held.length).toBeLessThanOrEqual(1);
	});
});
