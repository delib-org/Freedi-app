/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { StatementType } from '@freedi/shared-types';
import { getFirestoreAdmin, verifyAuthHeader } from '@/lib/firebase/admin';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { checkAdminAccess } from '@/lib/utils/adminAccess';
import { GET as readFamily, POST as suggest } from '../../../../app/api/research/documents/[documentId]/family/route';
import { POST as publish, DELETE as removeDraft } from '../../../../app/api/research/documents/[documentId]/draft/route';
import { POST as evaluate } from '../../../../app/api/research/documents/[documentId]/evaluation/route';
import { GET as readList } from '../../../../app/api/research/questions/[questionId]/documents/route';
import type { FamilyView } from '@/types/documentFamily';

const DELETED = Symbol('deleted');

jest.mock('firebase-admin/firestore', () => ({ FieldValue: { delete: () => DELETED } }));
jest.mock('@/lib/firebase/admin', () => ({
  verifyAuthHeader: jest.fn(),
  verifySessionCookieValue: jest.fn(),
  getFirestoreAdmin: jest.fn(),
  getFirebaseAdmin: jest.fn(),
}));
jest.mock('@/lib/admin/blocklist', () => ({ isUserBlocked: jest.fn() }));
jest.mock('@/lib/researchMode/notify', () => ({ notifyFollowers: jest.fn() }));

type Fields = Record<string, unknown>;
let store: Record<string, Record<string, Fields>>;

function valueAt(row: Fields, path: string): unknown {
  return path.split('.').reduce<unknown>((at, key) => (at as Fields | undefined)?.[key], row);
}

function fakeDb(): unknown {
  const docRef = (name: string, id: string) => ({
    id,
    name,
    get: async () => ({ id, exists: Boolean(store[name]?.[id]), data: () => store[name]?.[id] }),
    set: async (data: Fields) => {
      (store[name] ??= {})[id] = data;
    },
    update: async (data: Fields) => {
      const next = { ...store[name][id], ...data };
      for (const key of Object.keys(next)) if (next[key] === DELETED) delete next[key];
      store[name][id] = next;
    },
    delete: async () => {
      delete store[name]?.[id];
    },
    collection: (sub: string) => ({ doc: (subId: string) => docRef(`${name}/${id}/${sub}`, subId) }),
  });
  type Ref = ReturnType<typeof docRef>;
  type Test = (row: Fields) => boolean;
  const query = (name: string, tests: Test[], limit = Infinity): Fields => ({
    where: (field: string, _op: string, value: unknown) =>
      query(name, [...tests, (row) => valueAt(row, field) === value], limit),
    orderBy: () => query(name, tests, limit),
    limit: (count: number) => query(name, tests, count),
    get: async () => {
      const docs = Object.entries(store[name] ?? {})
        .filter(([, row]) => tests.every((test) => test(row)))
        .sort(([, a], [, b]) => Number(valueAt(a, 'doc.order') ?? 0) - Number(valueAt(b, 'doc.order') ?? 0))
        .slice(0, limit)
        .map(([id, row]) => ({ id, ref: docRef(name, id), data: () => row }));

      return { docs, size: docs.length, empty: docs.length === 0 };
    },
  });
  const writes = () => {
    const pending: Array<() => Promise<void>> = [];

    return {
      set: (target: Ref, data: Fields) => void pending.push(() => target.set(data)),
      update: (target: Ref, data: Fields) => void pending.push(() => target.update(data)),
      delete: (target: Ref) => void pending.push(() => target.delete()),
      commit: async () => {
        for (const write of pending) await write();
      },
    };
  };

  return {
    collection: (name: string) => ({ ...query(name, []), doc: (id = `d${Math.random()}`) => docRef(name, id) }),
    batch: writes,
    runTransaction: async (run: (t: Fields) => Promise<unknown>) => {
      const batch = writes();
      const result = await run({ ...batch, get: (target: { get: () => unknown }) => target.get() });
      await batch.commit();

      return result;
    },
  };
}

function call(body?: Fields, method = 'POST'): NextRequest {
  return new NextRequest('http://localhost/api/research', {
    method,
    headers: { authorization: 'Bearer token' },
    ...(body && { body: JSON.stringify(body) }),
  });
}

const of = (documentId: string) => ({ params: Promise.resolve({ documentId }) });
const signIn = (uid: string): void => {
  (verifyAuthHeader as jest.Mock).mockResolvedValue({ uid, email: `${uid}@x.org`, displayName: uid, isAnonymous: false });
};
const family = async (documentId = 'doc'): Promise<FamilyView> => (await readFamily(call(undefined, 'GET'), of(documentId))).json();
async function suggested(body: Fields, from = 'doc'): Promise<{ status: number; id: string; error?: string }> {
  const response = await suggest(call(body), of(from));
  const json = await response.json();

  return { status: response.status, id: json.documentId, error: json.error };
}
const paragraph = (id: string, parentId: string, order: number, extra: Fields = {}): Fields => ({
  statementId: id,
  parentId,
  topParentId: parentId,
  statementType: StatementType.paragraph,
  statement: `Text ${id}`,
  creatorId: 'owner',
  createdAt: order,
  doc: { isOfficialParagraph: true, order, paragraphType: 'paragraph' },
  ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  store = {
    statements: {
      group: { statementId: 'group', parentId: 'top', topParentId: 'group', parents: ['top'], statementType: StatementType.group, statement: 'Group', creatorId: 'owner', createdAt: 0 },
      // As Sign's home screen makes it: a question named after its only document
      question: { statementId: 'question', parentId: 'group', topParentId: 'group', parents: ['top', 'group'], statementType: StatementType.question, statement: 'Tomato plan', creatorId: 'owner', createdAt: 0 },
      doc: {
        statementId: 'doc', parentId: 'question', topParentId: 'group', parents: ['top', 'group', 'question'],
        statementType: StatementType.option, statement: 'Tomato plan', creatorId: 'owner', creator: { uid: 'owner', displayName: 'Owner' },
        createdAt: 1, consensus: 0, signSettings: { researchMode: true, isPublic: true },
      },
      p1: paragraph('p1', 'doc', 0),
      p2: paragraph('p2', 'doc', 1),
      gone: paragraph('gone', 'doc', 2, { hide: true }),
      wording: { statementId: 'wording', parentId: 'p1', statementType: StatementType.option, statement: 'Other text', creatorId: 'r', createdAt: 3 },
    },
  };
  (getFirestoreAdmin as jest.Mock).mockReturnValue(fakeDb());
  (isUserBlocked as jest.Mock).mockResolvedValue(false);
  signIn('researcher');
});

describe('suggesting another document', () => {
  it('asks for the question while it only repeats the title', async () => {
    expect((await family()).questionState).toBe('needs-wording');
    expect((await suggested({ title: 'Plan B', start: 'empty' })).status).toBe(400);

    const { id } = await suggested({ title: 'Plan B', start: 'empty', question: 'How do we find blight early?' });
    expect(store.statements.question.statement).toBe('How do we find blight early?');
    expect(store.statements[id]).toMatchObject({
      parentId: 'question', topParentId: 'group', statementType: StatementType.option, isDocument: true,
      researchFirstDocumentId: 'doc', researchIsDraft: true, hide: true, creatorId: 'researcher',
      signSettings: { researchMode: false, isHidden: true },
    });
  });

  it('keeps no email, and no name where names are hidden', async () => {
    const { id } = await suggested({ title: 'Plan B', start: 'empty', question: 'Which plan?' });
    const { creator } = store.statements[id] as { creator: { email: string; displayName: string } };
    expect(creator.email).toBe('');
    expect(creator.displayName).not.toBe('researcher');
  });

  it('refuses a wording once someone else worded the question', async () => {
    store.statements.question.statement = 'Which plan?';
    const refused = await suggested({ title: 'Plan B', start: 'empty', question: 'Mine' });
    expect(refused.status).toBe(409);
    expect(store.statements.question.statement).toBe('Which plan?');
    expect((await suggested({ title: 'Plan B', start: 'empty' })).status).toBe(200);
  });

  it('copies the text and order only', async () => {
    const { id } = await suggested({ title: 'Plan B', start: 'copy', question: 'Which plan?' });
    const copies = Object.values(store.statements).filter((row) => row.parentId === id);
    expect(copies.map(({ statement }) => statement)).toEqual(['Text p1', 'Text p2']);
    expect(copies[0]).toMatchObject({ topParentId: id, creatorId: 'researcher', doc: { isOfficialParagraph: true, order: 0 } });
    expect(Object.values(store.statements).filter((row) => row.parentId === copies[0].statementId)).toEqual([]);
  });

  it('makes the question in the place of a document that has none', async () => {
    store.statements.doc = { ...store.statements.doc, parentId: 'group', parents: ['top', 'group'] };
    expect((await family()).questionState).toBe('needs-question');
    const { id } = await suggested({ title: 'Plan B', start: 'empty', question: 'Which plan?' });
    const questionId = store.statements.doc.parentId as string;
    expect(store.statements[questionId]).toMatchObject({ statementType: StatementType.question, parentId: 'group', topParentId: 'group', statement: 'Which plan?' });
    expect(store.statements.doc).toMatchObject({ topParentId: 'group', parents: ['top', 'group', questionId] });
    expect(store.statements[id].parentId).toBe(questionId);
  });

  it('puts a top document under a new top question, as one of its options', async () => {
    store.statements.doc = { ...store.statements.doc, parentId: 'top', topParentId: 'doc', parents: [], statementType: StatementType.document };
    const { id } = await suggested({ title: 'Plan B', start: 'empty', question: 'Which plan?' });
    const questionId = store.statements.doc.parentId as string;
    expect(store.statements[questionId]).toMatchObject({ parentId: 'top', topParentId: questionId, parents: [] });
    expect(store.statements.doc).toMatchObject({ topParentId: questionId, parents: [questionId], statementType: StatementType.option, isDocument: true });
    expect(store.statements[id]).toMatchObject({ parentId: questionId, topParentId: questionId });
    expect(store.statements[id].parentId).toBe(questionId);
  });

  it('allows three per person', async () => {
    await suggested({ title: 'B', start: 'empty', question: 'Which plan?' });
    await suggested({ title: 'C', start: 'empty' });
    await suggested({ title: 'D', start: 'empty' });
    expect((await family()).left).toBe(0);
    expect((await suggested({ title: 'E', start: 'empty' })).status).toBe(409);
  });

  it('does nothing outside Research Mode', async () => {
    store.statements.doc.signSettings = { researchMode: false };
    expect((await readFamily(call(undefined, 'GET'), of('doc'))).status).toBe(404);
    expect((await suggested({ title: 'B', start: 'empty', question: 'Which plan?' })).status).toBe(404);
  });

  it('tells who may suggest and evaluate', async () => {
    expect((await family()).mayWrite).toBe(true);
    store.statements.doc.signSettings = { researchMode: true, isPublic: true, isFrozen: true };
    expect((await family()).mayWrite).toBe(false);
    store.statements.doc.signSettings = { researchMode: true, isPublic: true };
    (verifyAuthHeader as jest.Mock).mockResolvedValue(null);
    expect((await family()).mayWrite).toBe(false);
  });

  it('refuses a guest', async () => {
    (verifyAuthHeader as jest.Mock).mockResolvedValue(null);
    expect((await suggested({ title: 'B', start: 'empty', question: 'Which plan?' })).status).toBe(401);
  });
});

describe('a draft', () => {
  let draftId: string;
  beforeEach(async () => {
    draftId = (await suggested({ title: 'Plan B', start: 'empty', question: 'Which plan?' })).id;
  });

  it('is seen and opened by its author only, also not by the first document\'s owner', async () => {
    expect((await family()).documents.map(({ isDraft }) => isDraft)).toEqual([false, true]);
    signIn('owner');
    expect((await family()).documents).toHaveLength(1);
    expect((await readFamily(call(undefined, 'GET'), of(draftId))).status).toBe(403);
    expect((await checkAdminAccess(getFirestoreAdmin(), draftId, 'owner')).isAdmin).toBe(false);
    expect((await checkAdminAccess(getFirestoreAdmin(), draftId, 'researcher')).isOwner).toBe(true);
  });

  it('is published only with a paragraph, into Research Mode', async () => {
    expect((await publish(call(), of(draftId))).status).toBe(400);
    store.statements.b1 = paragraph('b1', draftId, 0);
    expect((await publish(call(), of(draftId))).status).toBe(200);
    expect(store.statements[draftId]).toMatchObject({ hide: false, signSettings: { researchMode: true, isPublic: true } });
    expect(store.statements[draftId].researchIsDraft).toBeUndefined();
    signIn('owner');
    expect((await family()).documents).toHaveLength(2);
  });

  it('is published and deleted by its author only', async () => {
    store.statements.b1 = paragraph('b1', draftId, 0);
    signIn('other');
    expect((await publish(call(), of(draftId))).status).toBe(403);
    expect((await removeDraft(call(undefined, 'DELETE'), of(draftId))).status).toBe(403);
    signIn('researcher');
    expect((await removeDraft(call(undefined, 'DELETE'), of(draftId))).status).toBe(200);
    expect(store.statements[draftId]).toBeUndefined();
    expect(store.statements.b1).toBeUndefined();
  });
});

describe('a published sister', () => {
  beforeEach(() => {
    store.statements.question.statement = 'Which plan?';
    store.statements.sister = {
      ...store.statements.doc, statementId: 'sister', statement: 'Plan B', creatorId: 'author',
      creator: { uid: 'author', displayName: 'Author' }, researchFirstDocumentId: 'doc', createdAt: 5,
    };
  });

  it('has the first document\'s admins, not its author', async () => {
    const db = getFirestoreAdmin();
    expect((await checkAdminAccess(db, 'sister', 'author')).isAdmin).toBe(false);
    expect((await checkAdminAccess(db, 'sister', 'owner')).isOwner).toBe(true);
  });

  it('opens to the members of a private first document', async () => {
    store.statements.doc.signSettings = { researchMode: true, isPublic: false };
    store.statementsSubscribe = { 'member--doc': { role: 'member' } };
    signIn('member');
    expect((await readFamily(call(undefined, 'GET'), of('sister'))).status).toBe(200);
    signIn('stranger');
    expect((await readFamily(call(undefined, 'GET'), of('sister'))).status).toBe(403);
  });

  it('is listed under its question, most wanted first', async () => {
    store.statements.sister.consensus = 0.4;
    const response = await readList(call(undefined, 'GET'), { params: Promise.resolve({ questionId: 'question' }) });
    const list = (await response.json()) as FamilyView;
    expect(list.questionText).toBe('Which plan?');
    expect(list.documents.map(({ documentId }) => documentId)).toEqual(['sister', 'doc']);
  });

  it('is evaluated the standard way, never by its author', async () => {
    expect((await evaluate(call({ evaluation: 0.5 }), of('sister'))).status).toBe(200);
    expect(store.evaluations['researcher--sister']).toMatchObject({ statementId: 'sister', parentId: 'question', evaluation: 0.5 });
    expect(store.evaluations['researcher--sister'].source).toBeUndefined();
    expect((await evaluate(call({ evaluation: 0.3 }), of('sister'))).status).toBe(400);
    expect((await evaluate(call({ evaluation: null }), of('sister'))).status).toBe(200);
    expect(store.evaluations['researcher--sister']).toBeUndefined();
    signIn('author');
    expect((await evaluate(call({ evaluation: 1 }), of('sister'))).status).toBe(403);
  });
});
