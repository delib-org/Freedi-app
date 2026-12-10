import { Collections, OrganizationRole, StatementType } from '@freedi/shared-types';
import { asHandler, expectHttpsError, fakeDbFrom, makeRequest } from './testUtils';

jest.mock('firebase-functions/v2/https', () => ({
	onCall: (_opts: unknown, handler: unknown) => handler,
	HttpsError: class HttpsError extends Error {
		code: string;
		constructor(code: string, message: string) {
			super(message);
			this.code = code;
		}
	},
}));
jest.mock('../../db', () => {
	const { createFakeDb } = jest.requireActual('./fakeFirestore');

	return { db: createFakeDb() };
});
jest.mock('../../utils/httpAuth', () => ({ isSystemAdmin: jest.fn(async () => false) }));

import * as dbModule from '../../db';
import { fn_studioSignStats } from '../fn_studioSignStats';

const db = fakeDbFrom(dbModule);
const stats = asHandler<
	Record<string, unknown>,
	Record<string, { signed: number; rejected: number; commenters: number }>
>(fn_studioSignStats);

const ORG = 'org1';
const DOC = 'doc1';
const alice = { uid: 'alice', email: 'alice@example.com', name: 'Alice' };
const bob = { uid: 'bob', email: 'bob@example.com', name: 'Bob' };

function seedMember(uid: string, role: OrganizationRole): void {
	db.seed(Collections.organizationMembers, `${ORG}--${uid}`, {
		memberId: `${ORG}--${uid}`,
		organizationId: ORG,
		userId: uid,
		email: `${uid}@example.com`,
		displayName: uid,
		role,
		addedAt: 1,
		addedBy: 'alice',
		lastUpdate: 1,
	});
}

function seedLink(statementId: string): void {
	db.seed(Collections.organizationActivities, `${ORG}--${statementId}`, {
		activityId: `${ORG}--${statementId}`,
		organizationId: ORG,
		statementId,
		statementTitle: 'A document',
		addedBy: 'alice',
		addedByDisplayName: 'Alice',
		addedAt: 1,
		lastUpdate: 1,
		viaProcess: true,
	});
}

let seq = 0;
function seedSignature(signed: string, documentId = DOC): void {
	seq += 1;
	db.seed(Collections.signatures, `s${seq}`, { documentId, userId: `u${seq}`, signed });
}

function seedComment(creatorId: string, extra: Record<string, unknown> = {}): void {
	seq += 1;
	db.seed(Collections.statements, `c${seq}`, {
		statementId: `c${seq}`,
		topParentId: DOC,
		parentId: 'para1',
		statementType: StatementType.statement,
		creatorId,
		...extra,
	});
}

beforeEach(() => {
	db.reset();
	seq = 0;
	seedMember('alice', OrganizationRole.owner);
	seedLink(DOC);
});

describe('fn_studioSignStats', () => {
	it('counts signed, rejected and the people who commented', async () => {
		seedSignature('signed');
		seedSignature('signed');
		seedSignature('rejected');
		seedSignature('viewed'); // opened only: not counted
		seedComment('u1');
		seedComment('u1'); // same person twice: one commenter
		seedComment('u2');

		const r = await stats(makeRequest({ organizationId: ORG, documentIds: [DOC] }, alice));

		expect(r[DOC]).toEqual({ signed: 2, rejected: 1, commenters: 2 });
	});

	it('leaves hidden comments and other kinds of statements out', async () => {
		seedComment('u1', { hide: true });
		seedComment('u2', { statementType: StatementType.option }); // a suggestion, not a comment
		seedComment('u3');

		const r = await stats(makeRequest({ organizationId: ORG, documentIds: [DOC] }, alice));

		expect(r[DOC]).toEqual({ signed: 0, rejected: 0, commenters: 1 });
	});

	it('does not mix in another document', async () => {
		seedSignature('signed', 'doc2');

		const r = await stats(makeRequest({ organizationId: ORG, documentIds: [DOC] }, alice));

		expect(r[DOC]).toEqual({ signed: 0, rejected: 0, commenters: 0 });
	});

	it('refuses to report on a document this organization has not linked', async () => {
		seedSignature('signed', 'guessed');

		const r = await stats(makeRequest({ organizationId: ORG, documentIds: ['guessed'] }, alice));

		expect(r).toEqual({});
	});

	it('rejects a caller who is not an org admin', async () => {
		seedMember('bob', OrganizationRole.viewer);

		await expectHttpsError(
			stats(makeRequest({ organizationId: ORG, documentIds: [DOC] }, bob)),
			'permission-denied',
		);
	});

	it('rejects a malformed request', async () => {
		await expectHttpsError(
			stats(makeRequest({ organizationId: ORG, documentIds: 'nope' }, alice)),
			'invalid-argument',
		);
	});
});
