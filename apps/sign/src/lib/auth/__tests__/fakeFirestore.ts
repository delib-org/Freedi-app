/** Enough Firestore, in memory, for the route handlers; transactions run one at a time. */
type Fields = Record<string, unknown>;
export type Store = Record<string, Record<string, Fields>>;

interface FakeRef {
  id: string;
  get: () => Promise<{ exists: boolean; id: string; ref: FakeRef; data: () => Fields | undefined }>;
  set: (data: Fields) => Promise<void>;
  update: (data: Fields) => Promise<void>;
  delete: () => Promise<void>;
  collection: (name: string) => { doc: (id: string) => FakeRef };
}

/** What `FieldValue.increment(n)` is in these tests (mock firebase-admin/firestore with it). */
export const increment = (by: number): { by: number } => ({ by });
const isIncrement = (value: unknown): value is { by: number } =>
  typeof value === 'object' && value !== null && Object.keys(value).join() === 'by';

function merged(row: Fields, change: Fields): Fields {
  const next = { ...row };
  for (const [key, value] of Object.entries(change)) {
    next[key] = isIncrement(value) ? Number(next[key] ?? 0) + value.by : value;
  }

  return next;
}

export function fakeFirestore(store: Store): unknown {
  const ref = (name: string, id: string): FakeRef => {
    const self: FakeRef = {
      id,
      get: async () => {
        const row = store[name]?.[id];

        return { exists: row !== undefined, id, ref: self, data: () => row };
      },
      set: async (data) => void ((store[name] ??= {})[id] = data),
      update: async (data) => {
        if (!store[name]?.[id]) throw new Error(`No document ${name}/${id}`);
        store[name][id] = merged(store[name][id], data);
      },
      delete: async () => void delete store[name]?.[id],
      collection: (sub) => ({ doc: (subId) => ref(`${name}/${id}/${sub}`, subId) }),
    };

    return self;
  };
  const query = (name: string, tests: Array<(row: Fields) => boolean>): Fields => ({
    where: (field: string, op: string, value: unknown) =>
      query(name, [...tests, (row) => (op === 'in' ? (value as unknown[]).includes(row[field]) : row[field] === value)]),
    orderBy: () => query(name, tests),
    limit: () => query(name, tests),
    get: async () => {
      const ids = Object.keys(store[name] ?? {}).filter((id) => tests.every((test) => test(store[name][id])));
      const docs = await Promise.all(ids.map((id) => ref(name, id).get()));

      return { docs, size: docs.length, empty: docs.length === 0 };
    },
  });
  const writes = {
    get: (target: FakeRef) => target.get(),
    set: (target: FakeRef, data: Fields) => void target.set(data),
    update: (target: FakeRef, data: Fields) => void target.update(data),
    delete: (target: FakeRef) => void target.delete(),
  };
  let queue: Promise<unknown> = Promise.resolve();

  return {
    collection: (name: string) => ({ ...query(name, []), doc: (id: string) => ref(name, id) }),
    batch: () => ({ ...writes, commit: async () => undefined }),
    runTransaction: (run: (transaction: typeof writes) => Promise<unknown>) => {
      const result = queue.then(() => run(writes));
      queue = result.catch(() => undefined);

      return result;
    },
  };
}
