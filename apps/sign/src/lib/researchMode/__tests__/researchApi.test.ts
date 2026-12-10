/**
 * @jest-environment node
 */
import { NextRequest, NextResponse } from 'next/server';
import { BETA_PRIOR_VALIDITY, StatementType, UNTESTED_RESEARCH_SCORE } from '@freedi/shared-types';
import { getFirebaseAdmin, getFirestoreAdmin, verifyAuthHeader } from '@/lib/firebase/admin';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { checkAdminAccess, checkDocumentAccess } from '@/lib/utils/adminAccess';
import { POST as addArgument } from '../../../../app/api/research/arguments/route';
import { PUT as editArgument, DELETE as deleteArgument } from '../../../../app/api/research/arguments/[argumentId]/route';
import { POST as examine, DELETE as withdraw } from '../../../../app/api/research/arguments/[argumentId]/examination/route';
import { POST as separate, DELETE as join } from '../../../../app/api/research/arguments/[argumentId]/separation/route';
import { GET as readWording } from '../../../../app/api/research/wordings/[wordingId]/route';
import { GET as readDocument } from '../../../../app/api/research/documents/[documentId]/route';
import { POST as confirm } from '../../../../app/api/research/paragraphs/[paragraphId]/replacement/route';
import { POST as acceptDirectly } from '../../../../app/api/admin/suggestions/[suggestionId]/accept/route';
import { POST as evaluate } from '../../../../app/api/suggestion-evaluations/[suggestionId]/route';
import { POST as addComment, PUT as editComment, DELETE as deleteComment } from '../../../../app/api/comments/[paragraphId]/route';
import { POST as propose, PUT as editSuggestion, DELETE as deleteSuggestion } from '../../../../app/api/suggestions/[paragraphId]/route';
import { POST as evaluateComment } from '../../../../app/api/evaluations/[commentId]/route';
import { PATCH as patchParagraph } from '../../../../app/api/admin/paragraphs/[paragraphId]/route';
import { POST as manageData } from '../../../../app/api/admin/data-management/[docId]/route';

jest.mock('@/lib/firebase/admin', () => ({
  verifyAuthHeader: jest.fn(),
  verifySessionCookieValue: jest.fn(),
  getFirestoreAdmin: jest.fn(),
  getFirebaseAdmin: jest.fn(),
}));
jest.mock('@/lib/admin/blocklist', () => ({ isUserBlocked: jest.fn() }));
jest.mock('@/lib/utils/adminAccess', () => ({
  checkAdminAccess: jest.fn(),
  checkDocumentAccess: jest.fn(),
  getDocumentCollaborators: jest.fn(async () => []),
  checkPermission: (level: string | null) => level === 'admin' || level === 'owner',
}));

type Fields = Record<string, unknown>;
type Store = Record<string, Record<string, Fields>>;
let store: Store;

interface DocRef {
  id: string;
  name: string;
  get: () => Promise<unknown>;
  set: (data: Fields) => Promise<void>;
  update: (data: Fields) => Promise<void>;
  delete: () => Promise<void>;
  collection: (sub: string) => { doc: (subId?: string) => DocRef };
}

/** Enough Firestore for these routes: equality, `in`, array-contains, limit. */
function fakeDb(): unknown {
  const docRef = (name: string, id: string): DocRef => ({
    id,
    name,
    get: async () => ({ exists: Boolean(store[name]?.[id]), data: () => store[name]?.[id], ref: docRef(name, id) }),
    set: async (data: Fields) => { (store[name] ??= {})[id] = data; },
    update: async (data: Fields) => { store[name][id] = { ...store[name][id], ...data }; },
    delete: async () => { delete store[name]?.[id]; },
    collection: (sub: string) => ({ doc: (subId = `s${Math.random()}`) => docRef(`${name}/${id}/${sub}`, subId) }),
  });
  type Test = (row: Fields) => boolean;
  const query = (name: string, tests: Test[], max = Infinity): Fields => ({
    where: (field: string, op: string, value: unknown) =>
      query(name, [...tests, (row) => {
        const actual = row[field];
        if (op === 'in') return (value as unknown[]).includes(actual);
        if (op === 'array-contains') return Array.isArray(actual) && actual.includes(value);

        return actual === value;
      }], max),
    limit: (count: number) => query(name, tests, count),
    get: async () => {
      const docs = Object.values(store[name] ?? {})
        .filter((row) => tests.every((test) => test(row)))
        .slice(0, max)
        .map((row) => ({ id: Object.keys(store[name]).find((id) => store[name][id] === row) ?? '', data: () => row }));

      return { docs, size: docs.length, empty: docs.length === 0 };
    },
  });
  const transaction = {
    get: (target: { get: () => unknown }) => target.get(),
    set: (target: DocRef, data: Fields) => void target.set(data),
    update: (target: DocRef, data: Fields) => void target.update(data),
    delete: (target: DocRef) => void target.delete(),
  };

  return {
    collection: (name: string) => ({ ...query(name, []), doc: (id = `d${Math.random()}`) => docRef(name, id) }),
    batch: () => ({ ...transaction, commit: async () => undefined }),
    runTransaction: (run: (t: typeof transaction) => Promise<unknown>) => run(transaction),
  };
}

function call(body?: Fields, method = 'POST'): NextRequest {
  return new NextRequest('http://localhost/api/research', {
    method,
    headers: { authorization: 'Bearer token' },
    ...(body && { body: JSON.stringify(body) }),
  });
}

const argumentContext = (argumentId: string) => ({ params: Promise.resolve({ argumentId }) });
const wordingContext = (wordingId: string) => ({ params: Promise.resolve({ wordingId }) });

function signIn(uid: string, isAnonymous = false): void {
  (verifyAuthHeader as jest.Mock).mockResolvedValue({ uid, email: null, displayName: uid, isAnonymous });
}
function access(permissionLevel: string | null): void {
  (checkAdminAccess as jest.Mock).mockResolvedValue({
    isAdmin: permissionLevel !== null, permissionLevel, isViewer: permissionLevel === 'viewer',
  });
}
function settings(change: Fields): void {
  store.statements.doc.signSettings = { researchMode: true, ...change };
}
const jobs = (): string[] => Object.keys(store.researchModeJobs ?? {}).sort();
const newArgument = { parentId: 'p', text: 'Too vague', dialecticType: 'critique' };

const routes: Array<[string, () => Promise<NextResponse>]> = [
  ['add', () => addArgument(call(newArgument))],
  ['edit', () => editArgument(call({ text: 'Other text' }, 'PUT'), argumentContext('k1'))],
  ['delete', () => deleteArgument(call(undefined, 'DELETE'), argumentContext('k1'))],
  ['examine', () => examine(call({ vote: 'endorse' }), argumentContext('k1'))],
  ['withdraw', () => withdraw(call(undefined, 'DELETE'), argumentContext('k1'))],
  ['separate', () => separate(call(), argumentContext('k1'))],
  ['join', () => join(call(undefined, 'DELETE'), argumentContext('k1'))],
  ['read document', () => readDocument(call(undefined, 'GET'), { params: Promise.resolve({ documentId: 'doc' }) })],
  ['read', () => readWording(call(undefined, 'GET'), wordingContext('p'))],
];
const writes = routes.filter(([name]) => !name.startsWith('read'));

beforeEach(() => {
  jest.clearAllMocks();
  store = {
    statements: {
      doc: { statementId: 'doc', parentId: 'top', signSettings: { researchMode: true, researchShowNames: true } },
      p: { statementId: 'p', parentId: 'doc', topParentId: 'doc', statementType: StatementType.paragraph, statement: 'Text', creatorId: 'owner' },
      k1: {
        statementId: 'k1', parentId: 'p', parents: ['doc', 'p'], statementType: StatementType.evidence, statement: 'Why',
        creatorId: 'author', creator: { uid: 'author', displayName: 'Author' }, dialecticType: 'critique',
        researchValidity: BETA_PRIOR_VALIDITY, createdAt: 1,
      },
    },
  };
  (getFirestoreAdmin as jest.Mock).mockReturnValue(fakeDb());
  (getFirebaseAdmin as jest.Mock).mockReturnValue({ db: fakeDb() });
  (isUserBlocked as jest.Mock).mockResolvedValue(false);
  (checkDocumentAccess as jest.Mock).mockResolvedValue(false);
  access(null);
  signIn('reader');
});

describe('with Research Mode off', () => {
  it.each(routes)('%s answers 404 and writes nothing', async (_name, run) => {
    settings({ researchMode: false });
    const before = JSON.stringify(store);
    expect((await run()).status).toBe(404);
    expect(JSON.stringify(store)).toBe(before);
  });

  it('answers 404 before asking who is calling', async () => {
    settings({ researchMode: false });
    (verifyAuthHeader as jest.Mock).mockResolvedValue(null);
    expect((await addArgument(call(newArgument))).status).toBe(404);
  });

  it('an ordinary evaluation stores no research field and asks for no score', async () => {
    settings({ researchMode: false });
    await evaluate(call({ evaluation: 1 }), { params: Promise.resolve({ suggestionId: 'p' }) });
    expect(Object.keys(store.evaluations['reader--p']).filter((key) => key.startsWith('research'))).toEqual([]);
    expect(store.statements.p.researchScore).toBeUndefined();
    expect(jobs()).toEqual([]);
  });

  it('still refuses to evaluate what you wrote', async () => {
    settings({ researchMode: false });
    signIn('owner');
    const response = await evaluate(call({ evaluation: 1 }), { params: Promise.resolve({ suggestionId: 'p' }) });
    expect(response.status).toBe(403);
  });
});

describe('arguments counted together', () => {
  const key = 'researchValidity.separatedFrom';
  const inGroup = (id: string, groupId?: string, separatedFrom?: string[]): Fields => ({
    ...store.statements.k1, statementId: id, researchValidity: { ...BETA_PRIOR_VALIDITY, groupId, separatedFrom },
  });
  beforeEach(() => {
    store.statements.k1 = inGroup('k1', 'k1');
    store.statements.k2 = inGroup('k2', 'k1');
    store.statements.k3 = inGroup('k3', 'other');
  });

  it('only an admin separates', async () => {
    expect((await separate(call(), argumentContext('k1'))).status).toBe(403);
    expect((await join(call(undefined, 'DELETE'), argumentContext('k1'))).status).toBe(403);
  });

  it('separates from its group only, and asks for new scores', async () => {
    access('admin');
    expect((await separate(call(), argumentContext('k1'))).status).toBe(200);
    expect(store.statements.k1[key]).toEqual(['k2']);
    expect(store.statements.k2[key]).toBeUndefined();
    expect(jobs()).toEqual(['wording--p']);
  });

  it('undoes it, whichever of the two has it', async () => {
    access('admin');
    store.statements.k1 = inGroup('k1', undefined, ['k3']);
    store.statements.k2 = inGroup('k2', undefined, ['k1', 'k3']);
    await join(call(undefined, 'DELETE'), argumentContext('k1'));
    expect(store.statements.k1[key]).toEqual([]);
    expect(store.statements.k2[key]).toEqual(['k3']);
  });
});

describe('who may write', () => {
  it.each(writes)('%s refuses an anonymous visitor', async (_name, run) => {
    signIn('anon', true);
    expect((await run()).status).toBe(401);
  });
  it.each(writes)('%s refuses a blocked person', async (_name, run) => {
    (isUserBlocked as jest.Mock).mockResolvedValue(true);
    expect((await run()).status).toBe(403);
  });
  it.each(writes)('%s refuses a frozen document', async (_name, run) => {
    settings({ isFrozen: true });
    expect((await run()).status).toBe(403);
  });
  it.each(writes)('%s refuses a viewer', async (_name, run) => {
    access('viewer');
    expect((await run()).status).toBe(403);
  });
  it.each(routes)('%s refuses someone outside a private document', async (_name, run) => {
    settings({ isPublic: false });
    expect((await run()).status).toBe(403);
  });
});

describe('arguments', () => {
  it('stores an argument at the prior, with its full path, and asks for scoring', async () => {
    const response = await addArgument(call({ ...newArgument, parentId: 'k1' }));
    const { argumentId } = await response.json();
    expect(store.statements[argumentId]).toMatchObject({
      statementType: 'evidence', sourceApp: 'sign', dialecticType: 'critique', parentId: 'k1',
      parents: ['doc', 'p', 'k1'], creatorId: 'reader', evidenceStatus: 'pending', researchValidity: BETA_PRIOR_VALIDITY,
    });
    expect(jobs()).toEqual([`argument--${argumentId}`]);
  });

  it.each([{ dialecticType: 'standard' }, { dialecticType: undefined }, { text: ' ' }, { text: 'x'.repeat(2001) }])(
    'refuses %p',
    async (change) => expect((await addArgument(call({ ...newArgument, ...change }))).status).toBe(400),
  );

  it('answers 404 under a comment, the document or an unknown id', async () => {
    store.statements.c = { statementId: 'c', parentId: 'p', statementType: 'statement' };
    for (const parentId of ['c', 'doc', 'nothing', 'a/b', 7]) {
      expect((await addArgument(call({ ...newArgument, parentId }))).status).toBe(404);
    }
  });

  it('rewording makes a new argument and hides the old one', async () => {
    signIn('author');
    const response = await editArgument(call({ text: 'Clearer words' }, 'PUT'), argumentContext('k1'));
    const { argumentId } = await response.json();
    expect(store.statements.k1.hide).toBe(true);
    expect(store.statements[argumentId]).toMatchObject({ statement: 'Clearer words', dialecticType: 'critique' });
  });

  it.each([
    ['examined', () => { store.researchExaminations = { v: { statementId: 'k1' } }; }],
    ['answered', () => { store.statements.k2 = { ...store.statements.k1, statementId: 'k2', parentId: 'k1' }; }],
  ])('once %s, its author can neither edit nor delete it; an admin can delete', async (_why, arrange) => {
    arrange();
    signIn('author');
    expect((await editArgument(call({ text: 'Other text' }, 'PUT'), argumentContext('k1'))).status).toBe(409);
    expect((await deleteArgument(call(undefined, 'DELETE'), argumentContext('k1'))).status).toBe(409);
    signIn('boss');
    access('admin');
    expect((await deleteArgument(call(undefined, 'DELETE'), argumentContext('k1'))).status).toBe(200);
    expect(store.statements.k1.hide).toBe(true);
    expect(jobs()).toEqual(['wording--p']);
  });

  it('nobody else edits or deletes it', async () => {
    expect((await editArgument(call({ text: 'Other text' }, 'PUT'), argumentContext('k1'))).status).toBe(403);
    expect((await deleteArgument(call(undefined, 'DELETE'), argumentContext('k1'))).status).toBe(403);
  });
});

describe('examination', () => {
  it('is one changeable vote per person', async () => {
    await examine(call({ vote: 'endorse' }), argumentContext('k1'));
    await examine(call({ vote: 'reject' }), argumentContext('k1'));
    expect(Object.keys(store.researchExaminations)).toEqual(['reader--k1']);
    expect(store.researchExaminations['reader--k1']).toMatchObject({ evaluation: -1, documentId: 'doc' });
    expect(jobs()).toEqual(['wording--p']);
    await withdraw(call(undefined, 'DELETE'), argumentContext('k1'));
    expect(store.researchExaminations).toEqual({});
  });

  it('is not for the author, and not for wordings', async () => {
    expect((await examine(call({ vote: 'endorse' }), argumentContext('p'))).status).toBe(404);
    signIn('author');
    expect((await examine(call({ vote: 'endorse' }), argumentContext('k1'))).status).toBe(403);
  });

  it('refuses another vote', async () => {
    expect((await examine(call({ vote: 'maybe' }), argumentContext('k1'))).status).toBe(400);
  });

  it('cannot be cast through the evaluation route', async () => {
    const response = await evaluate(call({ evaluation: 1 }), { params: Promise.resolve({ suggestionId: 'k1' }) });
    expect(response.status).toBe(404);
  });
});

describe('evaluating a wording', () => {
  it('the importer may evaluate the current wording, and the score is asked for', async () => {
    signIn('owner');
    const response = await evaluate(call({ evaluation: 1 }), { params: Promise.resolve({ suggestionId: 'p' }) });
    // The consensus counters need FieldValue, which this fake does not apply.
    expect(response.status).toBe(200);
    expect(jobs()).toEqual(['wording--p']);
  });
});

describe('reading a wording', () => {
  it('gives counts and my vote, not who voted', async () => {
    store.researchExaminations = {
      a: { statementId: 'k1', evaluatorId: 'reader', evaluation: 1 },
      b: { statementId: 'k1', evaluatorId: 'someone', evaluation: -1 },
      c: { statementId: 'k1', evaluatorId: 'author', evaluation: 1 },
    };
    const body = await (await readWording(call(undefined, 'GET'), wordingContext('p'))).json();
    expect(body).toMatchObject({ isCurrent: true, score: null });
    expect(body.arguments).toHaveLength(1);
    expect(body.arguments[0]).toMatchObject({ endorsements: 1, rejections: 1, myVote: 1, authorName: 'Author' });
    expect(JSON.stringify(body)).not.toContain('someone');
  });

  it('hides names when the document hides them', async () => {
    settings({ researchShowNames: false, hideUserIdentity: false, identityDisplayMode: 'account' });
    const body = await (await readWording(call(undefined, 'GET'), wordingContext('p'))).json();
    expect(body.arguments[0].authorName).toBeNull();
  });

  it('is not for arguments', async () => {
    expect((await readWording(call(undefined, 'GET'), wordingContext('k1'))).status).toBe(404);
  });
});

describe("Sign's older routes leave arguments and wordings alone", () => {
  const paragraph = (paragraphId: string) => ({ params: Promise.resolve({ paragraphId }) });
  const comment = (commentId: string) => ({ params: Promise.resolve({ commentId }) });

  it('comments and suggestions cannot rewrite or delete an argument, with the mode on or off', async () => {
    signIn('author');
    for (const researchMode of [true, false]) {
      settings({ researchMode });
      const before = JSON.stringify(store);
      const statuses = [
        await editComment(call({ commentId: 'k1', statement: 'HACK' }), paragraph('x')),
        await deleteComment(call({ commentId: 'k1' }), paragraph('x')),
        await editSuggestion(call({ suggestionId: 'k1', suggestedContent: 'HACK HACK HACK' }), paragraph('x')),
        await deleteSuggestion(call({ suggestionId: 'k1' }), paragraph('x')),
      ].map(({ status }) => status);
      expect(statuses).toEqual([404, 404, 404, 404]);
      expect(JSON.stringify(store)).toBe(before);
    }
  });

  it('a wording is not evaluated as a comment, nor without an account, nor by a viewer', async () => {
    const asVisitor = await evaluateComment(call({ evaluation: 1, visitorId: 'anon_2_zzz' }), comment('p'));
    expect(asVisitor.status).toBe(404);
    signIn('anon', true);
    expect((await evaluate(call({ evaluation: 1 }), { params: Promise.resolve({ suggestionId: 'p' }) })).status).toBe(401);
    signIn('reader');
    access('viewer');
    expect((await evaluate(call({ evaluation: 1 }), { params: Promise.resolve({ suggestionId: 'p' }) })).status).toBe(403);
    expect(store.evaluations).toBeUndefined();
  });

  it('a proposal others tested keeps its text', async () => {
    signIn('author');
    store.statements.o = {
      statementId: 'o', parentId: 'p', topParentId: 'doc', statementType: 'option', statement: 'Other', creatorId: 'author',
      researchScore: UNTESTED_RESEARCH_SCORE,
    };
    const reword = () => editSuggestion(call({ suggestionId: 'o', suggestedContent: 'Another wording' }), paragraph('p'));
    expect((await reword()).status).toBe(200);
    store.evaluations = { v: { statementId: 'o', evaluatorId: 'reader', evaluation: 1 } };
    expect((await reword()).status).toBe(409);
  });

  it('an admin of another document cannot change them', async () => {
    access('owner');
    const patch = (id: string) => patchParagraph(call({ documentId: 'mine', content: 'HACK', type: 'paragraph' }, 'PATCH'), paragraph(id));
    expect((await patch('k1')).status).toBe(404);
    expect((await patch('p')).status).toBe(404);
    expect(store.statements.p.statement).toBe('Text');
  });
});

describe('limits', () => {
  it('a thread is at most ten deep', async () => {
    let parentId = 'p';
    let status = 200;
    let depth = 0;
    while (status === 200 && depth < 30) {
      const response = await addArgument(call({ ...newArgument, parentId }));
      status = response.status;
      if (status === 200) { parentId = (await response.json()).argumentId; depth += 1; }
    }
    expect([status, depth]).toEqual([409, 10]);
  });

  it('counts rewordings too', async () => {
    signIn('author');
    let argumentId = 'k1';
    let status = 200;
    let edits = 0;
    while (status === 200 && edits < 100) {
      const response = await editArgument(call({ text: 'Other words' }, 'PUT'), argumentContext(argumentId));
      status = response.status;
      if (status === 200) { argumentId = (await response.json()).argumentId; edits += 1; }
    }
    expect([status, edits]).toEqual([409, 59]);
  });

  it('does not store a name the document hides', async () => {
    settings({ researchShowNames: false, hideUserIdentity: false, identityDisplayMode: 'account' });
    const { argumentId } = await (await addArgument(call(newArgument))).json();
    expect((store.statements[argumentId].creator as Fields).displayName).not.toBe('reader');
  });
});

describe('clearing test data', () => {
  const clear = (docId: string) =>
    manageData(call({ action: 'clearTestData' }), { params: Promise.resolve({ docId }) });

  it('of my own proposal does not reach the arguments about it', async () => {
    access('owner');
    store.statements.k1.researchDocumentId = 'doc';
    store.statements.k1.parents = ['doc', 'p', 'mine'];
    await clear('mine');
    expect(store.statements.k1).toBeDefined();
  });

  it('of the document removes its arguments and examinations, and asks for new scores', async () => {
    access('owner');
    store.statements.k1.researchDocumentId = 'doc';
    store.researchExaminations = { 'r--k1': { statementId: 'k1', documentId: 'doc', evaluatorId: 'r' } };
    expect((await clear('doc')).status).toBe(200);
    expect(store.statements.k1).toBeUndefined();
    expect(store.researchExaminations).toEqual({});
    expect(jobs()).toEqual(['document--doc']);
  });
});

describe('the whole document', () => {
  const read = async () =>
    (await readDocument(call(undefined, 'GET'), { params: Promise.resolve({ documentId: 'doc' }) })).json();

  beforeEach(() => {
    const evidence = store.statements.k1;
    store.statements.k1 = { ...evidence, researchDocumentId: 'doc', hide: true };
    store.statements.k2 = { ...evidence, statementId: 'k2', parentId: 'k1', researchDocumentId: 'doc', relation: 'corroborate', statement: 'Reply', creatorId: 'second', createdAt: 2 };
    store.statements.gone = { ...evidence, statementId: 'gone', researchDocumentId: 'doc', hide: true };
    store.statements.o = { statementId: 'o', parentId: 'p', statementType: 'option', statement: 'Other', creatorId: 'second', createdAt: 3, researchScore: UNTESTED_RESEARCH_SCORE };
    store.statements.raw = { statementId: 'raw', parentId: 'p', statementType: 'option', statement: 'Never admitted', creatorId: 'x', createdAt: 4 };
  });

  it('keeps a deleted argument as a place only while something lives under it, without its text', async () => {
    const view = await read();
    const [current, other] = view.wordings;
    expect(view.wordings).toHaveLength(2);
    expect(current.arguments.map(({ argumentId }: Fields) => argumentId)).toEqual(['k1', 'k2']);
    expect(current.arguments[0]).toMatchObject({ isDeleted: true, text: '', authorName: null });
    expect(current.arguments[1]).toMatchObject({ chosen: 'critique', counted: 'strengthen' });
    expect(other).toMatchObject({ wordingId: 'o', paragraphId: 'p', isCurrent: false });
    expect(JSON.stringify(view)).not.toContain('Why');
  });

  it('counts only evaluations cast in the mode, and names no voter', async () => {
    store.evaluations = {
      a: { statementId: 'p', evaluatorId: 'voter', evaluation: 1, source: 'sign', isResearcher: true },
      b: { statementId: 'p', evaluatorId: 'before', evaluation: 1, source: 'sign' },
    };
    const view = await read();
    expect(view.wordings[0].evaluators).toBe(1);
    expect(JSON.stringify(view)).not.toContain('voter');
  });

  it('hides names but keeps one number per person', async () => {
    settings({ researchShowNames: false, hideUserIdentity: false, identityDisplayMode: 'account' });
    const { wordings } = await read();
    expect(wordings[1].authorName).toBeNull();
    expect(wordings[1].authorNumber).toBe(wordings[0].arguments[1].authorNumber);
    expect(JSON.stringify(wordings)).not.toContain('second');
  });

  it.each([
    ['a stranger to Firebase', () => (verifyAuthHeader as jest.Mock).mockResolvedValue(null), 'signIn'],
    ['an anonymous visitor', () => signIn('anon', true), 'signIn'],
    ['a viewer', () => access('viewer'), 'readOnly'],
    ['a frozen document', () => settings({ isFrozen: true }), 'frozen'],
    ['a researcher', () => undefined, null],
  ])('says why %s cannot write', async (_name, prepare, expected) => {
    prepare();
    expect((await read()).writeBlock).toBe(expected);
  });
});

describe('after the simulation', () => {
  it('"cannot judge" is stored as 0 and is not a test', async () => {
    expect((await examine(call({ vote: 'cannotJudge' }), argumentContext('k1'))).status).toBe(200);
    expect(store.researchExaminations['reader--k1'].evaluation).toBe(0);
    signIn('author');
    expect((await editArgument(call({ text: 'Other text' }, 'PUT'), argumentContext('k1'))).status).toBe(200);
  });

  it('an argument may carry a source', async () => {
    const { argumentId } = await (await addArgument(call({ ...newArgument, sourceUrl: ' https://example.com/data ' }))).json();
    expect(store.statements[argumentId].researchSourceUrl).toBe('https://example.com/data');
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'not a url', 'https://a:b@example.com', 7, `https://e.com/${'x'.repeat(600)}`])(
    'refuses the source %p',
    async (sourceUrl) => expect((await addArgument(call({ ...newArgument, sourceUrl }))).status).toBe(400),
  );

  const proposal = (improvesOn?: unknown) =>
    propose(call({ suggestedContent: 'A better text', originalContent: 'Text', documentId: 'doc', improvesOn }), {
      params: Promise.resolve({ paragraphId: 'p' }),
    });

  it('a proposal remembers the wording it improves on, in the mode only', async () => {
    const { suggestion } = await (await proposal('p')).json();
    expect(store.statements[suggestion.suggestionId].researchImprovesOn).toBe('p');
    settings({ researchMode: false });
    signIn('other');
    const { suggestion: plain } = await (await proposal('p')).json();
    expect(store.statements[plain.suggestionId].researchImprovesOn).toBeUndefined();
  });

  it.each(['k1', 'doc', 'missing', 5])('but not %p', async (improvesOn) => {
    expect((await proposal(improvesOn)).status).toBe(400);
  });

  it('comments are closed in the mode and open outside it', async () => {
    const comment = () =>
      addComment(call({ statement: 'Hello there', documentId: 'doc' }), { params: Promise.resolve({ paragraphId: 'p' }) });
    expect((await comment()).status).toBe(403);
    settings({ researchMode: false });
    expect((await comment()).status).not.toBe(403);
  });
});

describe('after the review', () => {
  it('a document that says nothing about names hides them', async () => {
    (store.statements.doc.signSettings as Fields).researchShowNames = undefined;
    const body = await (await readWording(call(undefined, 'GET'), wordingContext('p'))).json();
    expect(body.arguments[0].authorName).toBeNull();
  });

  it('an admin can delete an argument under a deleted one, and nobody can examine it', async () => {
    store.statements.k2 = { ...store.statements.k1, statementId: 'k2', parentId: 'k1' };
    store.statements.k1.hide = true;
    expect((await examine(call({ vote: 'endorse' }), argumentContext('k2'))).status).toBe(404);
    expect((await deleteArgument(call(undefined, 'DELETE'), argumentContext('k2'))).status).toBe(403);
    access('owner');
    expect((await deleteArgument(call(undefined, 'DELETE'), argumentContext('k2'))).status).toBe(200);
    expect(store.statements.k2.hide).toBe(true);
    expect((await deleteArgument(call(undefined, 'DELETE'), argumentContext('k1'))).status).toBe(404);
  });
});

describe('replacing a text', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const replace = (wordingId: unknown = 'o') =>
    confirm(call({ wordingId }), { params: Promise.resolve({ paragraphId: 'p' }) });
  const conditions = JSON.stringify({ refutationWeight: 4, waitingPeriodDays: 7, closureThreshold: 0.9 });

  beforeEach(() => {
    store.statements.p.researchScore = UNTESTED_RESEARCH_SCORE;
    store.statements.o = { statementId: 'o', parentId: 'p', statementType: 'option', statement: 'A < B\nand C', creatorId: 'second', createdAt: 2, researchScore: UNTESTED_RESEARCH_SCORE };
    store.statements.o2 = { ...store.statements.o, statementId: 'o2' };
    store.researchReplacements = {
      p: { paragraphId: 'p', documentId: 'doc', currentId: 'p', currentText: 'Text', candidateId: 'o', probability: 0.95, blocks: [], accruedMs: 8 * DAY, runningSince: 10, newestProposalAt: 2, conditions, updatedAt: 10 },
    };
    access('owner');
    signIn('owner');
  });

  it('makes the proposal the text, keeps the old one and its arguments, and leaves the rest in the running', async () => {
    const response = await replace();
    expect(response.status).toBe(200);
    expect(store.statements.p).toMatchObject({ statement: 'A &lt; B<br>and C', researchCurrentWordingId: 'o' });
    expect(store.statements.p.researchEarlierWordings).toMatchObject([
      { wordingId: 'p', text: 'Text', replacedBy: 'o', confirmedBy: 'owner', version: 1, probability: 0.95 },
    ]);
    expect(store.statements.history_1_p).toMatchObject({ statement: 'Text', hide: true });
    expect(store.statements.k1.parentId).toBe('p');
    expect(store.statements.o2).not.toHaveProperty(['versionControl.forVersion']);
    expect(jobs()).toContain('wording--o');

    const view = await (await readDocument(call(undefined, 'GET'), { params: Promise.resolve({ documentId: 'doc' }) })).json();
    expect(view.wordings.map(({ wordingId }: Fields) => wordingId)).toEqual(['o', 'o2']);
    expect(view.wordings[0]).toMatchObject({ isCurrent: true, paragraphId: 'p' });
    expect(view.earlier).toMatchObject([{ wordingId: 'p', text: 'Text', isCurrent: false }]);
    expect(view.replacements).toEqual([]);

    // The replaced text is closed, the paragraph is not
    expect((await addArgument(call(newArgument))).status).toBe(409);
    expect((await examine(call({ vote: 'endorse' }), argumentContext('k1'))).status).toBe(409);
    expect((await evaluate(call({ evaluation: 1 }), { params: Promise.resolve({ suggestionId: 'p' }) })).status).toBe(409);
    expect((await addArgument(call({ ...newArgument, parentId: 'o' }))).status).toBe(200);
    const proposal = { suggestedContent: 'A third text', originalContent: 'x', documentId: 'doc', improvesOn: 'o' };
    expect((await propose(call(proposal), { params: Promise.resolve({ paragraphId: 'p' }) })).status).toBe(200);

    // The current text cannot be withdrawn by its author
    signIn('second');
    const own = { params: Promise.resolve({ paragraphId: 'p' }) };
    expect((await deleteSuggestion(call({ suggestionId: 'o' }, 'DELETE'), own)).status).toBe(409);
  });

  const state = (change: Fields) => Object.assign(store.researchReplacements.p, change);
  it.each<[string, () => void]>([
    ['the period is not over', () => state({ accruedMs: DAY, runningSince: Date.now() })],
    ['something blocks it', () => state({ blocks: ['waitingCurrent'] })],
    ['another wording leads', () => state({ candidateId: 'o2' })],
    ['the values changed', () => settings({ researchModeAdvanced: { refutationWeight: 8 } })],
    ['the text changed meanwhile', () => state({ currentId: 'z' })],
    ['the proposal was hidden', () => { store.statements.o.hide = true; }],
    ['a newer proposal exists', () => { store.statements.o2.createdAt = 11; }],
    ['another proposal is ahead', () => { store.statements.o2.researchScore = { ...UNTESTED_RESEARCH_SCORE, combined: 0.9 }; }],
    ['an argument is not scored yet', () => { store.researchModeJobs = { 'argument--k1': { requestedAt: 11 } }; }],
    ['the document is being updated', () => { store.researchModeJobs = { 'document--doc': { requestedAt: 11 } }; }],
    ['the text was edited meanwhile', () => state({ currentText: 'Other' })],
    ['a vote is not counted yet', () => { store.researchModeJobs = { 'wording--o': { requestedAt: 11 } }; }],
    ['nobody looked yet', () => { store.researchReplacements = {}; }],
  ])('refuses when %s', async (_why, prepare) => {
    prepare();
    expect((await replace()).status).toBe(409);
    expect(store.statements.p.statement).toBe('Text');
    expect(store.statements.history_1_p).toBeUndefined();
  });

  it('is not held by a hidden, unscored or foreign child', async () => {
    store.statements.junk = { ...store.statements.o2, statementId: 'junk', researchScore: undefined, createdAt: 9e15 };
    store.statements.o2 = { ...store.statements.o2, hide: true, createdAt: 99 };
    expect((await replace()).status).toBe(200);
  });

  it('asks once more for a job whose run failed', async () => {
    store.researchModeJobs = { 'wording--o': { kind: 'wording', targetId: 'o', requestedAt: 11, requestId: 'old' } };
    expect((await replace()).status).toBe(409);
    expect(store.researchModeJobs['wording--o'].requestId).not.toBe('old');
  });

  it('is for admins, in the mode, on an open document', async () => {
    settings({ isFrozen: true });
    expect((await replace()).status).toBe(403);
    settings({ researchMode: false });
    expect((await replace()).status).toBe(404);
    settings({});
    access('collaborator');
    expect((await replace()).status).toBe(403);
    access('owner');
    expect((await replace(7)).status).toBe(400);
    expect(store.statements.p.statement).toBe('Text');
  });

  it('no older tool goes around it', async () => {
    const accept = acceptDirectly(call({ documentId: 'doc', paragraphId: 'p' }), { params: Promise.resolve({ suggestionId: 'o' }) });
    expect((await accept).status).toBe(409);
    const edit = patchParagraph(call({ documentId: 'doc', content: 'New text', type: 'paragraph' }, 'PATCH'), { params: Promise.resolve({ paragraphId: 'p' }) });
    expect((await edit).status).toBe(409);
    expect(store.statements.p.statement).toBe('Text');
  });
});

it('takes an argument on the text a paragraph has, though its proposal is hidden', async () => {
  Object.assign(store.statements.p, { researchCurrentWordingId: 'o', statement: 'New' });
  store.statements.o = {
    statementId: 'o', parentId: 'p', parents: ['doc', 'p'], statementType: StatementType.option, statement: 'New', hide: true,
    creatorId: 'owner', researchScore: UNTESTED_RESEARCH_SCORE,
  };
  expect((await addArgument(call({ ...newArgument, parentId: 'o' }))).status).toBe(200);
  store.statements.p.researchCurrentWordingId = undefined;
  expect((await addArgument(call({ ...newArgument, parentId: 'o' }))).status).toBe(404);
});
