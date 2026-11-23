import type { ClassBallot, ClassTable } from '@freedi/shared-types';
import { closeBallot, freezeBallot } from '../fn_classBallot';
import { resetVote } from '../fn_classResetVote';
import { tableStep } from '../fn_classTableStep';
import { FakeFirestore } from './fakeFirestore';

/** The ballot's races: close counts the vote docs, re-freeze refuses once voted, reset stops votes first. */

const MAIN = 'main1';
const TEACHER = 'teacher';
const OPEN: ClassBallot = { candidateIds: ['p1', 'p2'], frozenAt: 1 };

function seed(ballot?: ClassBallot, step = 'vote'): FakeFirestore {
	const fake = new FakeFirestore();
	fake.seed(`statements/${MAIN}`, {
		statementId: MAIN,
		parentId: 'top',
		topParentId: MAIN,
		statementType: 'question',
		creatorId: TEACHER,
		statementSettings: { lessonPlan: { steps: [step], stepIndex: 0 } },
	});
	fake.seed(`statementsSubscribe/${TEACHER}--${MAIN}`, {
		userId: TEACHER,
		statementId: MAIN,
		role: 'admin',
	});
	fake.seed('statements/ch', {
		statementId: 'ch',
		parentId: MAIN,
		statementType: 'question',
		createdAt: 5,
		statementSettings: { classRole: 'challenge', ...(ballot ? { ballot } : {}) },
	});
	for (const [id, consensus] of [
		['p1', 0.9],
		['p2', 0.1],
	] as const) {
		fake.seed(`statements/${id}`, {
			statementId: id,
			parentId: 'ch',
			statementType: 'option',
			consensus,
		});
	}

	return fake;
}

function vote(fake: FakeFirestore, uid: string, optionId: string): void {
	fake.seed(`votes/${uid}--ch`, { voteId: `${uid}--ch`, parentId: 'ch', statementId: optionId });
}

const ballotOf = (fake: FakeFirestore): ClassBallot | undefined =>
	(fake.read('statements/ch') as { statementSettings?: { ballot?: ClassBallot } })
		.statementSettings?.ballot;

describe('closeBallot counts the vote docs', () => {
	it('decides from the votes even when selections has not caught up', async () => {
		const fake = seed(OPEN);
		// p2 has more votes although consensus favours p1; selections (async) is still empty.
		vote(fake, 'a', 'p2');
		vote(fake, 'b', 'p2');
		vote(fake, 'c', 'p1');

		const res = await closeBallot(fake.asFirestore(), TEACHER, { mainId: MAIN });

		expect(res.decisionId).toBe('p2');
	});

	it('ignores withdrawn votes and votes for non-candidates', async () => {
		const fake = seed(OPEN);
		vote(fake, 'a', 'none');
		vote(fake, 'b', 'other');
		vote(fake, 'c', 'p1');

		expect((await closeBallot(fake.asFirestore(), TEACHER, { mainId: MAIN })).decisionId).toBe(
			'p1',
		);
	});
});

describe('freezeBallot after votes exist', () => {
	it('refuses a re-freeze with the votes-cast reason and keeps the candidates', async () => {
		const fake = seed(OPEN);
		vote(fake, 'a', 'p1');

		await expect(
			freezeBallot(fake.asFirestore(), TEACHER, { mainId: MAIN }),
		).rejects.toMatchObject({ code: 'failed-precondition', reason: 'votes-cast' });
		expect(ballotOf(fake)?.candidateIds).toEqual(['p1', 'p2']);
	});

	it('still freezes the first time and re-freezes while nobody has voted', async () => {
		const fake = seed();
		const db = fake.asFirestore();
		await freezeBallot(db, TEACHER, { mainId: MAIN });
		await expect(freezeBallot(db, TEACHER, { mainId: MAIN })).resolves.toMatchObject({
			candidateIds: expect.any(Array),
		});
	});
});

describe('resetVote stops the votes before deleting them', () => {
	it('pauses an open ballot first, so a late vote is refused while the delete runs', async () => {
		const fake = seed(OPEN, 'summary');
		vote(fake, 'a', 'p1');
		const db = fake.asFirestore();
		const seen: Array<number | undefined> = [];
		const realBatch = db.batch.bind(db);
		db.batch = (() => {
			const b = realBatch();
			const commit = b.commit.bind(b);
			b.commit = async () => {
				seen.push(ballotOf(fake)?.pausedAt);

				return commit();
			};

			return b;
		}) as typeof db.batch;

		const res = await resetVote(db, TEACHER, { mainId: MAIN });

		expect(res.votesDeleted).toBe(1);
		expect(seen.length).toBeGreaterThan(0);
		expect(seen.every((pausedAt) => typeof pausedAt === 'number')).toBe(true);
		expect(fake.list('votes')).toHaveLength(0);
		expect(ballotOf(fake)).toBeUndefined();
	});

	it('refuses a ballot that started running between the look and the pause', async () => {
		const fake = seed(OPEN, 'vote');

		await expect(resetVote(fake.asFirestore(), TEACHER, { mainId: MAIN })).rejects.toMatchObject({
			reason: 'vote-running',
		});
	});
});

describe('claimPen reads the ballot inside the transaction', () => {
	it('refuses when the vote opens after the challenge lookup', async () => {
		const fake = seed(undefined, 'proposals');
		fake.seed('statementsSubscribe/a--main1', {
			userId: 'a',
			statementId: MAIN,
			role: 'member',
			tableId: 'main1--1',
		});
		const table: ClassTable = {
			tableId: 'main1--1',
			mainId: MAIN,
			n: 1,
			memberUids: ['a'],
			noDeviceMembers: [],
			step: 'write',
			askerUid: null,
			turn: 1,
			writingMode: 'each',
			writingLocked: false,
			spokenUids: ['a'],
			usedQuestionIds: [],
			updatedAt: 0,
		};
		fake.seed('classTables/main1--1', table);
		const db = fake.asFirestore();
		const realTx = db.runTransaction.bind(db);
		db.runTransaction = ((fn: Parameters<typeof realTx>[0]) => {
			// The teacher opens the vote after tableStep has already looked the challenge up.
			fake.seed('statements/ch', {
				...(fake.read('statements/ch') ?? {}),
				statementSettings: { classRole: 'challenge', ballot: OPEN },
			});

			return realTx(fn);
		}) as typeof db.runTransaction;

		await expect(
			tableStep(db, 'a', { tableId: 'main1--1', action: 'claimPen' }, () => 5),
		).rejects.toMatchObject({ reason: 'vote-running' });
	});
});
