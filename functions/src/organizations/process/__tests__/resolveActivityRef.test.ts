import { Role } from '@freedi/shared-types';
import { fakeDbFrom } from '../../__tests__/testUtils';
import { ORG, makeKit } from './processTestKit';

jest.mock('firebase-functions/v2/https', () => {
	const { MockHttpsError } = jest.requireActual('./processTestKit');

	return { onCall: (_opts: unknown, handler: unknown) => handler, HttpsError: MockHttpsError };
});
jest.mock('../../../db', () => {
	const { createFakeDb } = jest.requireActual('../../__tests__/fakeFirestore');

	return { db: createFakeDb() };
});
jest.mock('../../../utils/httpAuth', () => ({ isSystemAdmin: jest.fn(async () => false) }));

import * as dbModule from '../../../db';
import { isSystemAdmin } from '../../../utils/httpAuth';
import { resolveActivityRef, type ResolveContext } from '../resolveActivityRef';

const db = fakeDbFrom(dbModule);
const kit = makeKit(db);
const mockIsSystemAdmin = isSystemAdmin as jest.MockedFunction<typeof isSystemAdmin>;

const ctx: ResolveContext = {
	uid: 'alice',
	organizationId: ORG,
	adminUserIds: new Set(['alice', 'bob']),
};

beforeEach(() => {
	db.reset();
	mockIsSystemAdmin.mockReset();
	mockIsSystemAdmin.mockResolvedValue(false);
	kit.seedOrgWithCast();
});

describe('resolveActivityRef', () => {
	describe('statements', () => {
		it('names the tool of what it finds', async () => {
			kit.seedStatement('plain', { creatorId: 'bob' });
			kit.seedStatement('doc', { creatorId: 'bob', statementType: 'document' });
			kit.seedStatement('lesson', { creatorId: 'alice', lessonPlan: true });
			kit.seedStatement('flagged', { creatorId: 'bob', statementType: 'option', isDocument: true });

			const tools = await Promise.all(
				['plain', 'doc', 'lesson', 'flagged'].map(
					async (id) => (await resolveActivityRef({ kind: 'statement', id }, ctx)).tool,
				),
			);

			expect(tools).toEqual(['main', 'sign', 'class', 'sign']);
		});

		it('lets the link host decide when the hint fits, and ignores one that does not', async () => {
			kit.seedStatement('plain', { creatorId: 'bob' });
			kit.seedStatement('doc', { creatorId: 'bob', statementType: 'document' });
			const tool = async (id: string, hint: 'join' | 'class' | 'sign'): Promise<string> =>
				(await resolveActivityRef({ kind: 'statement', id, tool: hint }, ctx)).tool;

			expect(await tool('plain', 'join')).toBe('join');
			expect(await tool('plain', 'class')).toBe('main');
			expect(await tool('plain', 'sign')).toBe('main');
			expect(await tool('doc', 'join')).toBe('sign');
		});

		it('allows what the organization owns without a trust test, and plans no record', async () => {
			kit.seedStatement('owned', { organizationId: ORG, creatorId: 'gone-admin' });

			const resolved = await resolveActivityRef({ kind: 'statement', id: 'owned' }, ctx);

			expect(resolved.allowed).toBe(true);
			expect(resolved.grant).toBeUndefined();
		});

		it('plans a record for a statement written inside the circle of trust', async () => {
			kit.seedStatement('theirs', { creatorId: 'bob' });

			const resolved = await resolveActivityRef({ kind: 'statement', id: 'theirs' }, ctx);

			expect(resolved).toMatchObject({ allowed: true, title: 'Title of theirs' });
			expect(resolved.grant?.statements.map((s) => s.statementId)).toEqual(['theirs']);
		});

		it('allows a statement nested under a trusted author', async () => {
			kit.seedStatement('parent', { creatorId: 'bob' });
			kit.seedStatement('nested', { creatorId: 'nobody', parentId: 'parent', parents: ['parent'] });

			expect((await resolveActivityRef({ kind: 'statement', id: 'nested' }, ctx)).allowed).toBe(
				true,
			);
		});

		it('refuses a stranger statement with a reason and no title', async () => {
			kit.seedStatement('strange', { creatorId: 'nobody', title: 'Secret' });

			const resolved = await resolveActivityRef({ kind: 'statement', id: 'strange' }, ctx);

			expect(resolved).toMatchObject({ allowed: false, reason: 'not-in-organization', title: '' });
			expect(resolved.body).toBeUndefined();
		});

		it('lets a system admin link anything', async () => {
			mockIsSystemAdmin.mockResolvedValue(true);
			kit.seedStatement('strange', { creatorId: 'nobody' });

			expect((await resolveActivityRef({ kind: 'statement', id: 'strange' }, ctx)).allowed).toBe(
				true,
			);
		});

		it('refuses a plain option, a missing statement and a class home', async () => {
			kit.seedStatement('opt', { creatorId: 'bob', statementType: 'option' });
			kit.seedStatement('home', { creatorId: 'alice', lessonPlan: true, classHome: true });

			expect(await resolveActivityRef({ kind: 'statement', id: 'opt' }, ctx)).toMatchObject({
				allowed: false,
				reason: 'unsupported',
			});
			expect(await resolveActivityRef({ kind: 'statement', id: 'ghost' }, ctx)).toMatchObject({
				allowed: false,
				reason: 'not-found',
			});
			expect(await resolveActivityRef({ kind: 'statement', id: 'home' }, ctx)).toMatchObject({
				allowed: false,
				reason: 'unsupported',
			});
		});

		it('accepts a document option only when flagged isDocument, also when owned', async () => {
			kit.seedStatement('owned-opt', { organizationId: ORG, statementType: 'option' });
			kit.seedStatement('owned-doc', {
				organizationId: ORG,
				statementType: 'option',
				isDocument: true,
			});

			expect((await resolveActivityRef({ kind: 'statement', id: 'owned-opt' }, ctx)).allowed).toBe(
				false,
			);
			expect((await resolveActivityRef({ kind: 'statement', id: 'owned-doc' }, ctx)).allowed).toBe(
				true,
			);
		});
	});

	describe('Class lessons', () => {
		it('needs the teacher: creator, subscribed admin, or system admin', async () => {
			kit.seedStatement('mine', { creatorId: 'alice', lessonPlan: true });
			kit.seedStatement('bobs', { creatorId: 'bob', lessonPlan: true });
			kit.seedStatement('shared', { creatorId: 'bob', lessonPlan: true });
			kit.seedSubscription('alice', 'shared', Role.admin);

			expect((await resolveActivityRef({ kind: 'statement', id: 'mine' }, ctx)).allowed).toBe(true);
			expect(await resolveActivityRef({ kind: 'statement', id: 'bobs' }, ctx)).toMatchObject({
				allowed: false,
				reason: 'not-teacher',
			});
			expect((await resolveActivityRef({ kind: 'statement', id: 'shared' }, ctx)).allowed).toBe(
				true,
			);

			mockIsSystemAdmin.mockResolvedValue(true);
			expect((await resolveActivityRef({ kind: 'statement', id: 'bobs' }, ctx)).allowed).toBe(true);
		});

		it('never plans a record or a grant', async () => {
			kit.seedStatement('mine', { creatorId: 'alice', lessonPlan: true });

			expect(
				(await resolveActivityRef({ kind: 'statement', id: 'mine' }, ctx)).grant,
			).toBeUndefined();
		});
	});

	describe('surveys', () => {
		it('resolves to the head question and covers every question', async () => {
			kit.seedStatement('head', { creatorId: 'bob', title: 'Head' });
			kit.seedStatement('second', { creatorId: 'bob' });
			kit.seedSurvey('s1', ['head', 'second', 'deleted'], 'Survey title');

			const resolved = await resolveActivityRef({ kind: 'survey', id: 's1' }, ctx);

			expect(resolved).toMatchObject({
				allowed: true,
				activityId: 'head',
				title: 'Survey title',
				tool: 'massConsensus',
			});
			expect(resolved.body).toMatchObject({ kind: 'survey', questionIds: ['head', 'second'] });
			expect(resolved.grant?.statements.map((s) => s.statementId)).toEqual(['head', 'second']);
		});

		it('plans nothing for a survey the organization owns', async () => {
			kit.seedStatement('head', { organizationId: ORG });
			kit.seedSurvey('s1', ['head']);

			const resolved = await resolveActivityRef({ kind: 'survey', id: 's1' }, ctx);

			expect(resolved.allowed).toBe(true);
			expect(resolved.grant).toBeUndefined();
		});

		it('refuses a missing survey, an empty survey and a stranger survey', async () => {
			kit.seedSurvey('empty', []);
			kit.seedStatement('x', { creatorId: 'nobody' });
			kit.seedSurvey('strange', ['x']);

			expect(await resolveActivityRef({ kind: 'survey', id: 'ghost' }, ctx)).toMatchObject({
				allowed: false,
				reason: 'not-found',
				tool: 'massConsensus',
			});
			expect(await resolveActivityRef({ kind: 'survey', id: 'empty' }, ctx)).toMatchObject({
				allowed: false,
				reason: 'no-questions',
			});
			expect(await resolveActivityRef({ kind: 'survey', id: 'strange' }, ctx)).toMatchObject({
				allowed: false,
				reason: 'not-in-organization',
				title: '',
			});
		});
	});

	describe('Tables registrations', () => {
		it('allows the host, an org admin hosting, and a system admin', async () => {
			kit.seedTable('mine', 'alice', 'Our tables');
			kit.seedTable('bobs', 'bob');
			kit.seedTable('foreign', 'someone-else');

			expect(await resolveActivityRef({ kind: 'tableAssignment', id: 'mine' }, ctx)).toMatchObject({
				allowed: true,
				title: 'Our tables',
				tool: 'tables',
			});
			expect((await resolveActivityRef({ kind: 'tableAssignment', id: 'bobs' }, ctx)).allowed).toBe(
				true,
			);
			expect(
				await resolveActivityRef({ kind: 'tableAssignment', id: 'foreign' }, ctx),
			).toMatchObject({ allowed: false, reason: 'not-host', title: '' });

			mockIsSystemAdmin.mockResolvedValue(true);
			expect(
				(await resolveActivityRef({ kind: 'tableAssignment', id: 'foreign' }, ctx)).allowed,
			).toBe(true);
		});

		it('never plans a grant, and reports a missing registration', async () => {
			kit.seedTable('mine', 'alice');

			expect(
				(await resolveActivityRef({ kind: 'tableAssignment', id: 'mine' }, ctx)).grant,
			).toBeUndefined();
			expect(await resolveActivityRef({ kind: 'tableAssignment', id: 'ghost' }, ctx)).toMatchObject(
				{ allowed: false, reason: 'not-found' },
			);
		});
	});
});
