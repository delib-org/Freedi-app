/**
 * @jest-environment node
 *
 * Reading a statement by id, and an email subscription by its address, against
 * an in-memory Firestore.
 */
import { NextRequest } from 'next/server';
import { GET as readStatement } from '../../../../app/api/statements/[id]/route';
import { DELETE as unsubscribe, GET as readSubscription } from '../../../../app/api/statements/[id]/subscribe/route';

type Doc = Record<string, unknown>;
const mockStore = new Map<string, Doc>();

jest.mock('@/lib/firebase/admin', () => {
  const ref = (key: string) => ({
    get: async () => ({ exists: mockStore.has(key), data: () => mockStore.get(key) }),
    update: async (change: Doc) => void mockStore.set(key, { ...mockStore.get(key), ...change }),
  });
  const query = (name: string, tests: Array<(doc: Doc) => boolean>): Doc => ({
    where: (field: string, op: string, value: unknown) =>
      query(name, [
        ...tests,
        (doc) => (op === 'array-contains' ? (doc[field] as unknown[]).includes(value) : doc[field] === value),
      ]),
    limit: () => query(name, tests),
    get: async () => {
      const found = [...mockStore].filter(([key, doc]) => key.startsWith(`${name}/`) && tests.every((test) => test(doc)));

      return { empty: found.length === 0, docs: found.map(([key, doc]) => ({ ref: ref(key), data: () => doc })) };
    },
  });

  return {
    initializeFirebaseAdmin: jest.fn(),
    getFirestoreAdmin: () => ({
      collection: (name: string) => ({ ...query(name, []), doc: (id: string) => ref(`${name}/${id}`) }),
      batch: () => {
        const writes: Array<Promise<void>> = [];

        return {
          update: (target: ReturnType<typeof ref>, change: Doc) => void writes.push(target.update(change)),
          commit: () => Promise.all(writes),
        };
      },
    }),
  };
});
jest.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ verifyIdToken: async (uid: string) => ({ uid }) }),
}));

const at = (id: string) => ({ params: Promise.resolve({ id }) });
const call = (uid: string | null, query = '', method = 'GET') =>
  new NextRequest(`http://localhost/api${query}`, { method, headers: uid ? { authorization: `Bearer ${uid}` } : {} });

beforeEach(() => {
  mockStore.clear();
  const statement = (statementId: string, fields: Doc) =>
    mockStore.set(`statements/${statementId}`, {
      statementId, parentId: 'space', topParentId: 'space', statementType: 'question', creatorId: 'author', ...fields,
    });
  statement('old', {});
  statement('open', { accessScope: 'open' });
  statement('private', { accessScope: 'space' });
  statement('answer', { accessScope: 'space', statementType: 'option', parentId: 'private' });
  statement('lost', { accessScope: 'quarantined' });
  for (const role of ['member', 'admin', 'banned', 'waiting']) {
    mockStore.set(`statementsSubscribe/${role}--space`, { role });
  }
});

describe('GET /api/statements/[id]', () => {
  const statusFor = async (uid: string | null, id: string) => (await readStatement(call(uid), at(id))).status;

  it('needs no login for an open statement', async () => {
    expect([await statusFor(null, 'open'), await statusFor(null, 'old')]).toEqual([200, 200]);
  });

  it('hides a private one from everyone outside its space', async () => {
    for (const uid of [null, 'stranger', 'banned', 'waiting']) expect(await statusFor(uid, 'private')).toBe(404);
  });

  it('shows it to the space and to its author', async () => {
    for (const uid of ['member', 'admin', 'author']) expect(await statusFor(uid, 'private')).toBe(200);
  });

  it('shows a question and its answers to the people of a survey that holds it', async () => {
    mockStore.set('surveys/s', { surveyId: 's', creatorId: 'owner', questionIds: ['private'] });
    mockStore.set('surveyAdmins/s--helper', { surveyId: 's', userId: 'helper', role: 'viewer' });
    for (const uid of ['owner', 'helper']) {
      expect([await statusFor(uid, 'private'), await statusFor(uid, 'answer')]).toEqual([200, 200]);
    }
    expect(await statusFor('stranger', 'private')).toBe(404);
  });

  it('shows a quarantined one only to who administers it', async () => {
    expect([await statusFor('member', 'lost'), await statusFor('admin', 'lost')]).toEqual([404, 200]);
  });
});

describe('/api/statements/[id]/subscribe', () => {
  const EMAIL = '?email=a@b.co';
  const isActive = () => mockStore.get('emailSubscribers/sub')?.isActive;

  beforeEach(() => {
    mockStore.set('emailSubscribers/sub', { email: 'a@b.co', statementId: 'open', userId: 'me', isActive: true });
  });

  it('tells about a subscription only to its owner', async () => {
    const read = async (uid: string) => (await readSubscription(call(uid, EMAIL), at('open'))).json();
    expect((await readSubscription(call(null, EMAIL), at('open'))).status).toBe(401);
    expect(await read('other')).toEqual({ subscribed: false });
    expect(await read('me')).toEqual({ subscribed: true });
  });

  it('is stopped only by its owner', async () => {
    const stop = async (uid: string | null, query: string) =>
      (await unsubscribe(call(uid, query, 'DELETE'), at('open'))).status;
    expect(await stop(null, EMAIL)).toBe(401);
    expect(await stop('other', '?subscriberId=sub')).toBe(404);
    await stop('other', EMAIL);
    expect(isActive()).toBe(true);
    expect(await stop('me', '?subscriberId=sub')).toBe(200);
    expect(isActive()).toBe(false);
  });
});
