/**
 * In-memory Firestore for the export tests: `collection().where()...get()` with
 * `==` and `in`, paging by document id, and `collection().doc(id).get()`.
 * Read-only, which is all the exports do. A doc's `__createTime` (epoch ms)
 * becomes the snapshot's `createTime`.
 */

export type FakeDoc = Record<string, unknown>;
export type FakeData = Record<string, FakeDoc[]>;

interface Filter {
	field: string;
	op: string;
	value: unknown;
}

function matches(doc: FakeDoc, filters: Filter[]): boolean {
	return filters.every(({ field, op, value }) => {
		if (op === '==') return doc[field] === value;
		if (op === 'in') return Array.isArray(value) && value.includes(doc[field]);
		throw new Error(`fakeFirestore: unsupported op ${op}`);
	});
}

interface FakeSnapshot {
	index: number;
	data: () => FakeDoc;
	createTime?: { toMillis: () => number };
}

function toSnapshot(doc: FakeDoc, index: number): FakeSnapshot {
	const { __createTime: createTime, ...data } = doc;

	return {
		index,
		data: () => data,
		...(typeof createTime === 'number' ? { createTime: { toMillis: () => createTime } } : {}),
	};
}

interface FakeQuery {
	where: (field: string, op: string, value: unknown) => FakeQuery;
	orderBy: (field: string) => FakeQuery;
	limit: (size: number) => FakeQuery;
	startAfter: (last: FakeSnapshot) => FakeQuery;
	get: () => Promise<{ docs: FakeSnapshot[] }>;
}

function query(docs: FakeDoc[], filters: Filter[], size = Infinity, after = -1): FakeQuery {
	return {
		where: (field, op, value) => query(docs, [...filters, { field, op, value }], size, after),
		orderBy: () => query(docs, filters, size, after),
		limit: (n) => query(docs, filters, n, after),
		startAfter: (last) => query(docs, filters, size, last.index),
		get: async () => ({
			docs: docs
				.map(toSnapshot)
				.filter((snapshot) => snapshot.index > after && matches(docs[snapshot.index], filters))
				.slice(0, size),
		}),
	};
}

export function createFakeFirestore(data: FakeData) {
	return {
		collection: (name: string) => {
			const docs = data[name] ?? [];

			return {
				...query(docs, []),
				doc: (id: string) => ({
					get: async () => {
						const found = docs.find((d) => d.statementId === id);

						return { exists: !!found, data: () => found };
					},
				}),
			};
		},
	};
}
