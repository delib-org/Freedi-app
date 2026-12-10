import type { CallableRequest } from 'firebase-functions/v2/https';
import { HttpsError } from 'firebase-functions/v2/https';
import { Role, StatementType } from '@freedi/shared-types';
import type { JoinDeleteStatementTreeRequest } from '@freedi/shared-types';
import { FakeFirestore } from '../../../classroom/__tests__/fakeFirestore';
import { deleteStatementTree, fn_joinDeleteStatementTree } from '../fn_joinDeleteStatementTree';
import { MAX_ANCESTOR_LEVELS, MAX_TREE_DEPTH, WRITE_BATCH_SIZE } from '../constants';

/*
 * Tree used by most tests:
 *
 *   root                          (top; admin: root-admin)
 *     └── main                    (Join main question; admin: main-admin)
 *           ├── sq                (sub-question)
 *           │     ├── sq-para     (paragraph)
 *           │     ├── a1          (answer by participant p1)
 *           │     │     ├── a1-para
 *           │     │     └── a1-chat (chat by p2)
 *           │     │           └── a1-chat-para
 *           │     └── a2          (organizer answer, creatorRole admin)
 *           └── sibling           (another sub-question; admin: sibling-admin)
 */

const NOW = 1_800_000_000_000;

type Data = Record<string, unknown>;

function seedStatement(fake: FakeFirestore, id: string, data: Data): void {
	fake.seed(`statements/${id}`, {
		statementId: id,
		statement: id,
		creatorId: 'author',
		createdAt: NOW,
		lastUpdate: NOW,
		...data,
	});
}

function seedRole(fake: FakeFirestore, uid: string, statementId: string, role: Role): void {
	fake.seed(`statementsSubscribe/${uid}--${statementId}`, { userId: uid, statementId, role });
}

function seedTree(fake: FakeFirestore): void {
	seedStatement(fake, 'root', {
		parentId: 'top',
		topParentId: 'root',
		parents: [],
		statementType: StatementType.question,
		creatorId: 'root-admin',
	});
	seedStatement(fake, 'main', {
		parentId: 'root',
		topParentId: 'root',
		parents: ['root'],
		statementType: StatementType.question,
		creatorId: 'main-admin',
	});
	const under = (parents: string[]): Data => ({
		parentId: parents[parents.length - 1],
		topParentId: 'root',
		parents,
	});
	seedStatement(fake, 'sq', { ...under(['root', 'main']), statementType: StatementType.question });
	seedStatement(fake, 'sibling', {
		...under(['root', 'main']),
		statementType: StatementType.question,
	});
	seedStatement(fake, 'sq-para', {
		...under(['root', 'main', 'sq']),
		statementType: StatementType.paragraph,
	});
	seedStatement(fake, 'a1', {
		...under(['root', 'main', 'sq']),
		statementType: StatementType.option,
		creatorId: 'p1',
	});
	seedStatement(fake, 'a2', {
		...under(['root', 'main', 'sq']),
		statementType: StatementType.option,
		creatorId: 'organizer',
		creatorRole: Role.admin,
	});
	seedStatement(fake, 'a1-para', {
		...under(['root', 'main', 'sq', 'a1']),
		statementType: StatementType.paragraph,
		creatorId: 'p1',
	});
	seedStatement(fake, 'a1-chat', {
		...under(['root', 'main', 'sq', 'a1']),
		statementType: StatementType.statement,
		creatorId: 'p2',
	});
	seedStatement(fake, 'a1-chat-para', {
		...under(['root', 'main', 'sq', 'a1', 'a1-chat']),
		statementType: StatementType.paragraph,
		creatorId: 'p2',
	});
	seedRole(fake, 'root-admin', 'root', Role.admin);
	seedRole(fake, 'main-admin', 'main', Role.creator);
	seedRole(fake, 'sibling-admin', 'sibling', Role.admin);
	seedRole(fake, 'member', 'main', Role.member);
	fake.seed('evaluations/p2--a1', { parentId: 'sq', statementId: 'a1', evaluation: 1 });
}

function setup(): {
	fake: FakeFirestore;
	run: (uid: string | undefined, id: unknown) => Promise<unknown>;
} {
	const fake = new FakeFirestore();
	seedTree(fake);
	const firestore = fake.asFirestore();

	return {
		fake,
		run: (uid, statementId) => deleteStatementTree(firestore, uid, { statementId }),
	};
}

const exists = (fake: FakeFirestore, id: string): boolean =>
	fake.read(`statements/${id}`) !== undefined;

async function expectCode(promise: Promise<unknown>, code: string, reason?: string): Promise<void> {
	await expect(promise).rejects.toBeInstanceOf(HttpsError);
	await expect(promise).rejects.toMatchObject({ code });
	if (reason) await expect(promise).rejects.toMatchObject({ details: { reason } });
}

const SQ_TREE = ['sq', 'sq-para', 'a1', 'a2', 'a1-para', 'a1-chat', 'a1-chat-para'];
const A1_TREE = ['a1', 'a1-para', 'a1-chat', 'a1-chat-para'];

describe('fn_joinDeleteStatementTree — allowed callers', () => {
	it('lets a participant delete their own answer with everything under it', async () => {
		const { fake, run } = setup();
		await expect(run('p1', 'a1')).resolves.toEqual({ deleted: 4 });
		A1_TREE.forEach((id) => expect(exists(fake, id)).toBe(false));
		expect(exists(fake, 'a2')).toBe(true);
		expect(exists(fake, 'sq')).toBe(true);
	});

	it('lets the admin of the question delete an answer', async () => {
		const { fake, run } = setup();
		seedRole(fake, 'sq-admin', 'sq', Role.admin);
		await expect(run('sq-admin', 'a1')).resolves.toEqual({ deleted: 4 });
	});

	it('lets the admin of a main question nested under another root delete a sub-question tree', async () => {
		const { fake, run } = setup();
		await expect(run('main-admin', 'sq')).resolves.toEqual({ deleted: SQ_TREE.length });
		SQ_TREE.forEach((id) => expect(exists(fake, id)).toBe(false));
		expect(exists(fake, 'main')).toBe(true);
		expect(exists(fake, 'sibling')).toBe(true);
	});

	it('lets the root admin delete deep content (chat under an answer)', async () => {
		const { fake, run } = setup();
		await expect(run('root-admin', 'a1')).resolves.toEqual({ deleted: 4 });
		expect(exists(fake, 'a1-chat-para')).toBe(false);
	});

	it('finds an ancestor admin through the parentId chain when `parents` is missing', async () => {
		const { fake, run } = setup();
		for (const id of [...SQ_TREE, 'main']) {
			const data = fake.read(`statements/${id}`) ?? {};
			delete data.parents;
			delete data.topParentId;
			fake.seed(`statements/${id}`, data);
		}
		await expect(run('main-admin', 'a1')).resolves.toEqual({ deleted: 4 });
	});

	it('lets a participant-solutions delegate delete a participant answer', async () => {
		const { fake, run } = setup();
		fake.seed('joinDelegates/sq--delegate', {
			questionId: 'sq',
			userId: 'delegate',
			permissions: { canManageOrganizerSolutions: false, canManageParticipantSolutions: true },
		});
		await expect(run('delegate', 'a1')).resolves.toEqual({ deleted: 4 });
	});

	it('leaves evaluation docs in place', async () => {
		const { fake, run } = setup();
		await run('p1', 'a1');
		expect(fake.read('evaluations/p2--a1')).toEqual({
			parentId: 'sq',
			statementId: 'a1',
			evaluation: 1,
		});
	});

	it('deletes a 600-document tree completely, the target last', async () => {
		const fake = new FakeFirestore();
		seedTree(fake);
		const total = 600;
		for (let i = 0; i < total - 1; i++) {
			seedStatement(fake, `bulk-${i}`, {
				parentId: 'a1',
				parents: ['root', 'main', 'sq', 'a1'],
				statementType: StatementType.statement,
				creatorId: `u${i}`,
			});
		}
		const firestore = fake.asFirestore();
		const order: string[] = [];
		const makeBatch = firestore.batch.bind(firestore);
		const batchSpy = jest.spyOn(firestore, 'batch').mockImplementation(() => {
			const batch = makeBatch();
			const remove = batch.delete.bind(batch);
			batch.delete = ((ref: { id: string }) => {
				order.push(ref.id);

				return remove(ref as never);
			}) as typeof batch.delete;

			return batch;
		});
		// a1 + its 3 seeded descendants + 599 bulk chat messages
		await expect(
			deleteStatementTree(firestore, 'main-admin', { statementId: 'a1' }),
		).resolves.toEqual({
			deleted: total + 3,
		});
		expect(fake.list('statements').filter((s) => s.parentId === 'a1')).toHaveLength(0);
		expect(exists(fake, 'a1')).toBe(false);
		expect(batchSpy).toHaveBeenCalledTimes(Math.ceil((total + 3) / WRITE_BATCH_SIZE));
		// deepest first, the target last
		expect(order[0]).toBe('a1-chat-para');
		expect(order[order.length - 1]).toBe('a1');
	});

	it('returns { deleted: 0 } for a statement that is already gone', async () => {
		const { run } = setup();
		await expect(run('p1', 'gone')).resolves.toEqual({ deleted: 0 });
	});
});

describe('fn_joinDeleteStatementTree — denied callers', () => {
	it('refuses the admin of a sibling question', async () => {
		const { fake, run } = setup();
		await expectCode(run('sibling-admin', 'sq'), 'permission-denied');
		await expectCode(run('sibling-admin', 'a1'), 'permission-denied');
		SQ_TREE.forEach((id) => expect(exists(fake, id)).toBe(true));
	});

	it('refuses the admin of an unrelated root', async () => {
		const { fake, run } = setup();
		seedStatement(fake, 'other', { parentId: 'top', statementType: StatementType.question });
		seedRole(fake, 'other-admin', 'other', Role.admin);
		await expectCode(run('other-admin', 'a1'), 'permission-denied');
	});

	it('refuses a plain member, even one who wrote something inside the tree', async () => {
		const { fake, run } = setup();
		await expectCode(run('member', 'a1'), 'permission-denied');
		// p2 wrote a1-chat, not a1
		await expectCode(run('p2', 'a1'), 'permission-denied');
		A1_TREE.forEach((id) => expect(exists(fake, id)).toBe(true));
	});

	it('refuses a signed-out caller', async () => {
		const { run } = setup();
		await expectCode(run(undefined, 'a1'), 'unauthenticated');
	});

	it('refuses a signed-out caller at the callable boundary', async () => {
		const request = {
			data: { statementId: 'a1' },
		} as CallableRequest<JoinDeleteStatementTreeRequest>;
		await expect(fn_joinDeleteStatementTree.run(request)).rejects.toMatchObject({
			code: 'unauthenticated',
		});
	});

	it('refuses a delegate without the matching scope, and delegates on sub-questions', async () => {
		const { fake, run } = setup();
		fake.seed('joinDelegates/sq--delegate', {
			questionId: 'sq',
			userId: 'delegate',
			permissions: { canManageOrganizerSolutions: false, canManageParticipantSolutions: true },
		});
		// a2 is an organizer answer: needs canManageOrganizerSolutions
		await expectCode(run('delegate', 'a2'), 'permission-denied');
		fake.seed('joinDelegates/main--delegate', {
			questionId: 'main',
			userId: 'delegate',
			permissions: { canManageOrganizerSolutions: true, canManageParticipantSolutions: true },
		});
		await expectCode(run('delegate', 'sq'), 'permission-denied');
	});

	it('does not trust an admin role beyond MAX_ANCESTOR_LEVELS', async () => {
		const fake = new FakeFirestore();
		seedStatement(fake, 'l0', { parentId: 'top', statementType: StatementType.question });
		for (let i = 1; i <= MAX_ANCESTOR_LEVELS + 2; i++) {
			seedStatement(fake, `l${i}`, {
				parentId: `l${i - 1}`,
				statementType: StatementType.question,
			});
		}
		const leaf = `l${MAX_ANCESTOR_LEVELS + 2}`;
		seedStatement(fake, 'leaf-answer', { parentId: leaf, statementType: StatementType.option });
		seedRole(fake, 'far-admin', 'l0', Role.admin);
		await expectCode(
			deleteStatementTree(fake.asFirestore(), 'far-admin', { statementId: 'leaf-answer' }),
			'permission-denied',
		);
	});

	it('rejects a malformed id before reading anything', async () => {
		const { run } = setup();
		await expectCode(run('p1', 'statements/a1'), 'invalid-argument');
		await expectCode(run('p1', ''), 'invalid-argument');
		await expectCode(run('p1', 42), 'invalid-argument');
	});
});

describe('fn_joinDeleteStatementTree — refused targets', () => {
	it('refuses a root statement, even for its own admin', async () => {
		const { fake, run } = setup();
		await expectCode(run('root-admin', 'root'), 'failed-precondition', 'root');
		expect(exists(fake, 'root')).toBe(true);
	});

	it('refuses a Join main question (it holds sub-questions)', async () => {
		const { fake, run } = setup();
		await expectCode(run('main-admin', 'main'), 'failed-precondition', 'contains-question');
		await expectCode(run('root-admin', 'main'), 'failed-precondition', 'contains-question');
		expect(exists(fake, 'main')).toBe(true);
		expect(exists(fake, 'sq')).toBe(true);
	});

	it('refuses a question opened as a Join workspace, even without sub-questions', async () => {
		const { fake, run } = setup();
		seedStatement(fake, 'empty-main', {
			parentId: 'root',
			statementType: StatementType.question,
			creatorId: 'main-admin',
		});
		fake.seed('statementsSubscribe/main-admin--empty-main', {
			role: Role.admin,
			openedInJoin: NOW,
		});
		await expectCode(run('root-admin', 'empty-main'), 'failed-precondition', 'join-main');
	});

	it('refuses an Agora statement', async () => {
		const { fake, run } = setup();
		seedStatement(fake, 'agora-answer', {
			parentId: 'sq',
			statementType: StatementType.option,
			creatorId: 'p1',
			agoraSessionId: 'session-1',
		});
		await expectCode(run('p1', 'agora-answer'), 'failed-precondition', 'agora');
		expect(exists(fake, 'agora-answer')).toBe(true);
	});

	it('refuses the whole tree when a protected statement is inside it', async () => {
		const { fake, run } = setup();
		seedStatement(fake, 'class-reply', {
			parentId: 'a1',
			statementType: StatementType.statement,
			classReply: { proposalId: 'a1' },
		});
		await expectCode(run('p1', 'a1'), 'failed-precondition', 'class-reply');
		A1_TREE.forEach((id) => expect(exists(fake, id)).toBe(true));
	});

	it('refuses join-class homes and agreement ballots', async () => {
		const { fake, run } = setup();
		seedStatement(fake, 'home', {
			parentId: 'root',
			statementType: StatementType.question,
			creatorId: 'p1',
			statementSettings: { classHome: { classId: 'c' } },
		});
		seedStatement(fake, 'ballot', {
			parentId: 'sq',
			statementType: StatementType.option,
			creatorId: 'p1',
			agreementBallot: {},
		});
		await expectCode(run('p1', 'home'), 'failed-precondition', 'class-home');
		await expectCode(run('p1', 'ballot'), 'failed-precondition', 'agreement-ballot');
	});

	it('refuses a chat message or paragraph as the target', async () => {
		const { run } = setup();
		await expectCode(run('p2', 'a1-chat'), 'failed-precondition', 'unsupported-type');
	});

	it('refuses a tree deeper than MAX_TREE_DEPTH without deleting anything', async () => {
		const { fake, run } = setup();
		let parent = 'a1-chat-para';
		// a1-chat-para is level 2 under a1; levels 3 .. MAX_TREE_DEPTH + 1 make it one too deep
		for (let depth = 3; depth <= MAX_TREE_DEPTH + 1; depth++) {
			const id = `deep-${depth}`;
			seedStatement(fake, id, { parentId: parent, statementType: StatementType.paragraph });
			parent = id;
		}
		await expectCode(run('p1', 'a1'), 'failed-precondition', 'too-deep');
		A1_TREE.forEach((id) => expect(exists(fake, id)).toBe(true));
	});
});
