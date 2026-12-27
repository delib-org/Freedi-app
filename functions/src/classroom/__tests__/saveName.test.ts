import { saveName } from '../fn_classSaveName';
import { ClassroomError } from '../classroomErrors';
import { FakeFirestore } from './fakeFirestore';

/** Trello blAOdcXq: no two active students of one lesson keep the same name. */

const MAIN = 'main1';
const NOW = 1_800_000_000_000;

function seed(plan: Record<string, unknown> = {}): FakeFirestore {
	const fake = new FakeFirestore();
	fake.seed(`statements/${MAIN}`, {
		statementId: MAIN,
		parentId: 'top',
		topParentId: MAIN,
		statementType: 'question',
		creatorId: 'teacher',
		statementSettings: { lessonPlan: { steps: ['waiting'], stepIndex: 0, ...plan } },
	});

	return fake;
}

function join(
	fake: FakeFirestore,
	uid: string,
	displayName = '',
	extra: Record<string, unknown> = {},
): void {
	fake.seed(`statementsSubscribe/${uid}--${MAIN}`, {
		userId: uid,
		statementId: MAIN,
		role: 'member',
		user: { uid, displayName },
		...extra,
	});
}

function save(fake: FakeFirestore, uid: string, name: string) {
	return saveName(fake.asFirestore(), uid, { mainId: MAIN, name }, () => NOW);
}

function nameOf(fake: FakeFirestore, uid: string): unknown {
	return (fake.read(`statementsSubscribe/${uid}--${MAIN}`)?.user as { displayName?: string })
		?.displayName;
}

async function expectRefusal(promise: Promise<unknown>, reason: string): Promise<void> {
	await expect(promise).rejects.toBeInstanceOf(ClassroomError);
	await expect(promise).rejects.toMatchObject({ reason });
}

describe('classSaveName', () => {
	it('saves the name trimmed, with single spaces', async () => {
		const fake = seed();
		join(fake, 's0');
		await expect(save(fake, 's0', '  Noa   Levi ')).resolves.toEqual({ name: 'Noa Levi' });
		expect(nameOf(fake, 's0')).toBe('Noa Levi');
	});

	it('refuses a name another student has, ignoring case and spaces, without saying who', async () => {
		const fake = seed();
		join(fake, 's0', 'Noa Levi');
		join(fake, 's1');
		const attempt = save(fake, 's1', ' noa    LEVI');
		await expectRefusal(attempt, 'name-taken');
		await expect(attempt).rejects.toMatchObject({ message: 'This name is already taken' });
		expect(nameOf(fake, 's1')).toBe('');
	});

	it('does not count the student themself, a moved seat or a banned member', async () => {
		const fake = seed();
		join(fake, 's0', 'Noa', { renameRequested: true });
		join(fake, 's1', 'Dan', { seatMovedAt: NOW });
		join(fake, 's2', 'Gil', { role: 'banned' });
		join(fake, 's3');
		join(fake, 's4');
		await expect(save(fake, 's0', 'noa')).resolves.toEqual({ name: 'noa' });
		await expect(save(fake, 's3', 'Dan')).resolves.toEqual({ name: 'Dan' });
		await expect(save(fake, 's4', 'Gil')).resolves.toEqual({ name: 'Gil' });
	});

	it('refuses the name of a student without a device', async () => {
		const fake = seed();
		fake.seed(`classTables/${MAIN}_1`, {
			mainId: MAIN,
			n: 1,
			noDeviceMembers: [{ id: 'nd_1', name: 'Noa' }],
		});
		join(fake, 's0');
		await expectRefusal(save(fake, 's0', 'Noa'), 'name-taken');
	});

	it('does not give the same name to two who send it at the same moment', async () => {
		const fake = seed();
		fake.serializeTransactions = true;
		join(fake, 's0');
		join(fake, 's1');
		const results = await Promise.allSettled([save(fake, 's0', 'Noa'), save(fake, 's1', 'noa')]);
		expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
		expect([nameOf(fake, 's0'), nameOf(fake, 's1')].filter(Boolean)).toHaveLength(1);
	});

	it('frees a name once its holder has another one', async () => {
		const fake = seed();
		join(fake, 's0');
		join(fake, 's1');
		await save(fake, 's0', 'Noa');
		join(fake, 's0', 'Noa', { renameRequested: true });
		await save(fake, 's0', 'Noa B');
		await expect(save(fake, 's1', 'Noa')).resolves.toEqual({ name: 'Noa' });
	});

	it('answers the teacher rename request with the same check, and clears it', async () => {
		const fake = seed();
		join(fake, 's0', 'Noa');
		join(fake, 's1', 'Xx', { renameRequested: true });
		await expectRefusal(save(fake, 's1', 'Noa'), 'name-taken');
		await save(fake, 's1', 'Dan');
		expect(nameOf(fake, 's1')).toBe('Dan');
		expect(fake.read(`statementsSubscribe/s1--${MAIN}`)?.renameRequested).toBe(false);
	});

	it('does not rename a student nobody asked, but accepts the same name again', async () => {
		const fake = seed();
		join(fake, 's0', 'Noa');
		await expectRefusal(save(fake, 's0', 'Dan'), 'name-already-set');
		await expect(save(fake, 's0', 'Noa')).resolves.toEqual({ name: 'Noa' });
	});

	it('never tells a stranger, or a student who has a name, which names are taken', async () => {
		const fake = seed();
		join(fake, 's0', 'Noa');
		join(fake, 's1', 'Dan');
		await expect(save(fake, 'stranger', 'Noa')).rejects.toMatchObject({ code: 'not-found' });
		await expectRefusal(save(fake, 's1', 'Noa'), 'name-already-set');
	});

	it('refuses a stranger, an empty or endless name and an ended lesson', async () => {
		const fake = seed();
		join(fake, 's0');
		await expect(save(fake, 'stranger', 'Noa')).rejects.toMatchObject({ code: 'not-found' });
		await expect(save(fake, 's0', '   ')).rejects.toMatchObject({ code: 'invalid-argument' });
		await expect(save(fake, 's0', 'a'.repeat(61))).rejects.toMatchObject({
			code: 'invalid-argument',
		});
		const ended = seed({ status: 'ended', endedAt: NOW });
		join(ended, 's0');
		await expect(save(ended, 's0', 'Noa')).rejects.toBeInstanceOf(ClassroomError);
	});
});
