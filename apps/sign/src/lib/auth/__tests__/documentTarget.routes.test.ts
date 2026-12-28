/**
 * @jest-environment node
 *
 * The real routes and the real admin check: rights on one document must open
 * nothing in another.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getFirebaseAdmin, getFirestoreAdmin, verifyAuthHeader } from '@/lib/firebase/admin';
import { checkAdminAccess } from '@/lib/utils/adminAccess';
import * as blocklist from '@/lib/admin/blocklist';
import { fakeFirestore, Store } from './fakeFirestore';
import { signVisitorId } from '../visitorCookie';
import { PATCH as patchParagraph } from '../../../../app/api/admin/paragraphs/[paragraphId]/route';
import { POST as manageData } from '../../../../app/api/admin/data-management/[docId]/route';
import { POST as acceptText } from '../../../../app/api/admin/suggestions/accept-text/route';
import { POST as acceptSuggestion } from '../../../../app/api/admin/suggestions/[suggestionId]/accept/route';
import { POST as setVisibility } from '../../../../app/api/admin/suggestions/visibility/route';
import { POST as merge } from '../../../../app/api/admin/suggestions/merge/route';
import { GET as coherence } from '../../../../app/api/admin/versions/[docId]/[versionId]/coherence/route';
import { PUT as saveQuestion } from '../../../../app/api/demographics/questions/[docId]/[questionId]/route';
import { GET as readResponses } from '../../../../app/api/demographics/responses/[docId]/route';
import { POST as addComment, PUT as editComment } from '../../../../app/api/comments/[paragraphId]/route';
import { POST as suggest } from '../../../../app/api/suggestions/[paragraphId]/route';
import { POST as approve } from '../../../../app/api/approvals/[paragraphId]/route';
import { DELETE as withdrawVote, POST as vote } from '../../../../app/api/suggestion-evaluations/[suggestionId]/route';
import { DELETE as withdrawCommentVote, POST as voteComment } from '../../../../app/api/evaluations/[commentId]/route';

jest.mock('@/lib/firebase/admin', () => ({
  verifyAuthHeader: jest.fn(),
  verifySessionCookieValue: jest.fn(async () => null),
  getFirestoreAdmin: jest.fn(),
  getFirebaseAdmin: jest.fn(),
}));
jest.mock('firebase-admin/firestore', () => ({
  FieldValue: { increment: (by: number) => ({ by }), delete: () => undefined },
}));

const MINE = 'mine';
const THEIRS = 'theirs';
let store: Store;

function signIn(uid: string | null, isAnonymous = false): void {
  (verifyAuthHeader as jest.Mock).mockResolvedValue(uid && { uid, email: null, displayName: uid, isAnonymous });
}

function call(body?: Record<string, unknown>, method = 'POST', cookie?: string): NextRequest {
  return new NextRequest('http://localhost/api', {
    method,
    headers: { authorization: 'Bearer token', ...(cookie && { cookie }) },
    ...(body && { body: JSON.stringify(body) }),
  });
}
const at = <T>(params: T): { params: Promise<T> } => ({ params: Promise.resolve(params) });

const statement = (statementId: string, fields: Record<string, unknown>) => ({
  statementId, statement: `Text of ${statementId}`, creatorId: 'somebody', ...fields,
});

beforeEach(() => {
  jest.spyOn(console, 'info').mockImplementation(() => undefined);
  store = {
    statements: {
      [MINE]: statement(MINE, {
        parentId: 'top', topParentId: MINE, statementType: 'question', creatorId: 'attacker',
        signSettings: { demographicMode: 'custom' },
      }),
      [THEIRS]: statement(THEIRS, { parentId: 'top', topParentId: THEIRS, statementType: 'question', creatorId: 'owner' }),
      myPar: statement('myPar', { parentId: MINE, topParentId: MINE, statementType: 'paragraph' }),
      par: statement('par', { parentId: THEIRS, topParentId: THEIRS, statementType: 'paragraph' }),
      sug: statement('sug', { parentId: 'par', topParentId: THEIRS, statementType: 'option' }),
      com: statement('com', {
        parentId: 'par', topParentId: THEIRS, documentId: THEIRS, statementType: 'statement', creatorId: 'attacker', consensus: 0,
      }),
      nested: statement('nested', { parentId: 'q', topParentId: 'group', statementType: 'option', isDocument: true, creatorId: 'attacker' }),
      nestedPar: statement('nestedPar', { parentId: 'nested', topParentId: 'group', statementType: 'paragraph' }),
      group: statement('group', { parentId: 'top', topParentId: 'group', statementType: 'group', creatorId: 'owner' }),
      old: statement('old', {
        parentId: 'top', topParentId: 'old', statementType: 'question', creatorId: 'attacker', paragraphs: [{ paragraphId: 'inside' }],
      }),
    },
    documentVersions: { v1: { documentId: THEIRS, coherenceScore: 0.4 } },
    userDemographicQuestions: {
      theirQ: { userQuestionId: 'theirQ', statementId: THEIRS, scope: 'sign', question: 'Age' },
      myQ: { userQuestionId: 'myQ', statementId: MINE, scope: 'sign', question: 'Age' },
      groupQ: { userQuestionId: 'groupQ', statementId: 'group', topParentId: 'group', scope: 'group', question: 'Name' },
    },
    usersData: { a: { userQuestionId: 'groupQ', odlUserId: 'member', answer: 'Dana' } },
  };
  (getFirestoreAdmin as jest.Mock).mockReturnValue(fakeFirestore(store));
  (getFirebaseAdmin as jest.Mock).mockReturnValue({ db: fakeFirestore(store) });
  signIn('attacker');
});

afterEach(() => jest.restoreAllMocks());

const foreignWrites: Array<[string, () => Promise<NextResponse>]> = [
  ['edit a paragraph', () => patchParagraph(call({ documentId: MINE, content: 'HACK', type: 'paragraph' }, 'PATCH'), at({ paragraphId: 'par' }))],
  ['delete a comment', () => manageData(call({ action: 'deleteStatement', statementId: 'com' }), at({ docId: MINE }))],
  ['delete a document', () => manageData(call({ action: 'deleteStatement', statementId: THEIRS }), at({ docId: MINE }))],
  ['delete the document itself', () => manageData(call({ action: 'deleteStatement', statementId: MINE }), at({ docId: MINE }))],
  ['accept a text', () => acceptText(call({ documentId: MINE, paragraphId: 'par', proposedText: 'HACK' }))],
  ['accept a suggestion', () => acceptSuggestion(call({ documentId: MINE, paragraphId: 'par' }), at({ suggestionId: 'sug' }))],
  ['hide suggestions', () => setVisibility(call({ documentId: MINE, paragraphId: 'par', visibleSuggestionIds: ['x'] }))],
  ['merge suggestions', () => merge(call({ documentId: MINE, paragraphId: 'par', mergedText: 'HACK', sourceSuggestionIds: ['a', 'b'] }))],
  ['read coherence', () => coherence(call(undefined, 'GET'), at({ docId: MINE, versionId: 'v1' }))],
  ['take over a question', () => saveQuestion(call({ question: 'HACK', type: 'text' }, 'PUT'), at({ docId: MINE, questionId: 'theirQ' }))],
  ['comment elsewhere', () => addComment(call({ documentId: MINE, statement: 'HACK' }), at({ paragraphId: 'par' }))],
  ['suggest elsewhere', () => suggest(call({ documentId: MINE, suggestedContent: 'HACK HACK HACK', originalContent: 'x' }), at({ paragraphId: 'par' }))],
  ['approve elsewhere', () => approve(call({ documentId: MINE, approval: true }), at({ paragraphId: 'par' }))],
];

describe('the admin of one document', () => {
  it.each(foreignWrites)('cannot %s of another', async (_name, run) => {
    const before = JSON.stringify(store);
    expect((await run()).status).toBe(404);
    expect(JSON.stringify(store)).toBe(before);
  });

  it('still changes what is in their own, also when it sits in a group', async () => {
    const edit = (documentId: string, paragraphId: string) =>
      patchParagraph(call({ documentId, content: 'New', type: 'paragraph' }, 'PATCH'), at({ paragraphId }));
    expect((await edit(MINE, 'myPar')).status).toBe(200);
    expect((await edit('nested', 'nestedPar')).status).toBe(200);
    expect(store.statements.nestedPar.statement).toBe('New');
    expect((await saveQuestion(call({ question: 'Age?', type: 'text' }, 'PUT'), at({ docId: MINE, questionId: 'myQ' }))).status).toBe(200);
  });

  it('a viewer changes nothing', async () => {
    signIn('viewer');
    store[`documentCollaborators/${MINE}/collaborators`] = { viewer: { permissionLevel: 'viewer' } };
    const response = await patchParagraph(call({ documentId: MINE, content: 'New', type: 'paragraph' }, 'PATCH'), at({ paragraphId: 'myPar' }));
    expect(response.status).toBe(403);
  });
});

describe('who owns a document', () => {
  const isOwner = async (id: string): Promise<boolean> =>
    (await checkAdminAccess(getFirestoreAdmin(), id, 'attacker')).isOwner;

  it('the author of a comment or a suggestion does not', async () => {
    store.statements.sug.creatorId = 'attacker';
    store.statements.oldSug = statement('oldSug', { parentId: 'inside', topParentId: 'old', statementType: 'option', creatorId: 'attacker' });
    for (const id of ['com', 'sug', 'oldSug']) expect(await isOwner(id)).toBe(false);
  });

  it('the creator of a real one does', async () => {
    for (const id of [MINE, 'nested', 'old']) expect(await isOwner(id)).toBe(true);
  });

  it('owning a document in a group does not open the answers given to the group', async () => {
    store.statements.nested.signSettings = { demographicMode: 'inherit' };
    const read = async () => (await readResponses(call(undefined, 'GET'), at({ docId: 'nested' }))).json();
    expect(await read()).toMatchObject({ questions: [], responses: [] });
    store.statementsSubscribe = { 'attacker--group': { role: 'admin' } };
    expect(await read()).toMatchObject({ totalResponses: 1 });
  });
});

describe('participants', () => {
  it('comment on the document as a whole, and on paragraphs kept inside it', async () => {
    signIn('reader');
    for (const [documentId, paragraphId] of [[THEIRS, 'par'], [THEIRS, THEIRS], ['old', 'inside']]) {
      expect((await addComment(call({ documentId, statement: 'Hello' }), at({ paragraphId }))).status).toBe(200);
    }
  });

  it('need Google when the document says so, for every kind of response', async () => {
    store.statements[THEIRS].signSettings = { requireGoogleLogin: true };
    const respond = (): Array<Promise<NextResponse>> => [
      addComment(call({ documentId: THEIRS, statement: 'Hi' }), at({ paragraphId: 'par' })),
      suggest(call({ documentId: THEIRS, suggestedContent: 'Another text here', originalContent: 'x' }), at({ paragraphId: 'par' })),
      approve(call({ documentId: THEIRS, approval: true }), at({ paragraphId: 'par' })),
      vote(call({ evaluation: 1 }), at({ suggestionId: 'sug' })),
      voteComment(call({ evaluation: 1 }), at({ commentId: 'com' })),
    ];
    const statuses = async () => (await Promise.all(respond())).map(({ status }) => status);
    signIn('guest', true);
    expect(await statuses()).toEqual([403, 403, 403, 403, 403]);
    signIn('person');
    expect(await statuses()).toEqual([200, 200, 200, 200, 200]);
  });

  it('cannot edit with an anonymous id read off a comment', async () => {
    signIn(null);
    const victim = 'anon_1700000000000_abc123def';
    store.statements.com.creatorId = victim;
    const edit = (cookie: string) =>
      editComment(call({ commentId: 'com', statement: 'Changed' }, 'PUT', cookie), at({ paragraphId: 'par' }));
    expect((await edit(`_uid=${victim}`)).status).toBe(401);
    expect((await voteComment(call({ evaluation: 1, visitorId: 'anon_1_zzz' }), at({ commentId: 'com' }))).status).toBe(401);
    expect((await edit(`_uid=${await signVisitorId(victim)}`)).status).toBe(200);
  });
});

describe('votes', () => {
  beforeEach(() => signIn('reader'));

  it('the same vote sent five times at once counts once', async () => {
    await Promise.all(Array.from({ length: 5 }, () => vote(call({ evaluation: 1 }), at({ suggestionId: 'sug' }))));
    await Promise.all(Array.from({ length: 5 }, () => voteComment(call({ evaluation: 1 }), at({ commentId: 'com' }))));
    expect(store.statements.sug).toMatchObject({
      totalEvaluators: 1,
      evaluation: { numberOfEvaluators: 1, numberOfProEvaluators: 1, sumEvaluations: 1, averageEvaluation: 1 },
    });
    expect(store.statements.com.consensus).toBe(1);
  });

  it('a changed vote moves, and a withdrawn one leaves nothing, however often it is sent', async () => {
    await vote(call({ evaluation: 1 }), at({ suggestionId: 'sug' }));
    await vote(call({ evaluation: -1 }), at({ suggestionId: 'sug' }));
    expect(store.statements.sug.evaluation).toMatchObject({ numberOfProEvaluators: 0, numberOfConEvaluators: 1, sumEvaluations: -1 });
    await voteComment(call({ evaluation: -1 }), at({ commentId: 'com' }));
    const remove = () => [
      withdrawVote(call(undefined, 'DELETE'), at({ suggestionId: 'sug' })),
      withdrawCommentVote(call(undefined, 'DELETE'), at({ commentId: 'com' })),
    ];
    const statuses = (await Promise.all([...remove(), ...remove()])).map(({ status }) => status).sort();
    expect(statuses).toEqual([200, 200, 404, 404]);
    expect(store.statements.sug.evaluation).toMatchObject({ numberOfEvaluators: 0, sumEvaluations: 0, averageEvaluation: 0 });
    expect(store.statements.com.consensus).toBe(0);
    expect(store.evaluations).toEqual({});
  });

  it('someone blocked from the document does not vote', async () => {
    jest.spyOn(blocklist, 'isUserBlocked').mockResolvedValue(true);
    expect((await vote(call({ evaluation: 1 }), at({ suggestionId: 'sug' }))).status).toBe(403);
  });
});
