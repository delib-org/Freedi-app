/**
 * A tiny in-memory Firestore for the classroom engine's service tests.
 *
 * Supports what functions/src/classroom and the class-lesson migration use:
 * collection().doc() (and doc().collection() for subcollections), where()
 * queries with ==, in, array-contains and range ops on dotted fields,
 * orderBy / limit / startAfter, get/create/set (with { merge } or
 * { mergeFields })/update,
 * getAll, batch and runTransaction (reads then writes, applied at the end).
 * FieldValue.delete() comes from jest.setup.ts's mock as `{ _delete: true }`
 * and FieldValue.increment(n) as `{ _increment: n }` (applied by update and
 * by a merged set);
 * a dotted update key ('statementSettings.ballot') writes a nested field, as
 * Firestore does.
 */
import type { Firestore } from 'firebase-admin/firestore';

type Data = Record<string, unknown>;
type Filter = [string, unknown, string?];

interface SetOptions {
	merge?: boolean;
	mergeFields?: string[];
}

interface Precondition {
	lastUpdateTime?: number;
}

interface FakeRef {
	kind: 'doc';
	path: string;
	id: string;
	collection: string;
	get: () => Promise<FakeSnap>;
	create: (data: Data) => Promise<void>;
	set: (data: Data, options?: SetOptions) => Promise<void>;
	update: (data: Data, precondition?: Precondition) => Promise<void>;
	delete: () => Promise<void>;
	collectionOf: (name: string) => FakeCollection;
	listCollections: () => Promise<FakeCollection[]>;
}

interface FakeSnap {
	id: string;
	ref: FakeRef;
	exists: boolean;
	/** Changes with every write of the doc, as the condition of a conditional write. */
	updateTime: number;
	createTime?: { toMillis: () => number };
	data: () => Data | undefined;
}

interface FakeQuery {
	kind: 'query';
	collection: string;
	filters: Filter[];
	where: (field: string, op: string, value: unknown) => FakeQuery;
	orderBy: (field: string) => FakeQuery;
	limit: (n: number) => FakeQuery;
	startAfter: (snap: FakeSnap) => FakeQuery;
	get: () => Promise<{ docs: FakeSnap[]; empty: boolean; size: number }>;
}

interface FakeCollection {
	path?: string;
	doc: (id: string) => unknown;
	where: (field: string, op: string, value: unknown) => FakeQuery;
	orderBy: (field: string) => FakeQuery;
	limit: (n: number) => FakeQuery;
	get: () => Promise<{ docs: FakeSnap[]; empty: boolean; size: number }>;
}

interface QueryShape {
	order?: string;
	max?: number;
	after?: string;
}

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function isDelete(v: unknown): boolean {
	return typeof v === 'object' && v !== null && (v as { _delete?: boolean })._delete === true;
}

function applyUpdate(target: Data, patch: Data): Data {
	const out = clone(target);
	for (const [key, value] of Object.entries(patch)) {
		const parts = key.split('.');
		let node: Data = out;
		for (const part of parts.slice(0, -1)) {
			if (typeof node[part] !== 'object' || node[part] === null) node[part] = {};
			node = node[part] as Data;
		}
		const last = parts[parts.length - 1];
		const increment = incrementOf(value);
		if (isDelete(value)) delete node[last];
		else if (increment !== undefined) node[last] = ((node[last] as number) ?? 0) + increment;
		else node[last] = clone(value);
	}

	return out;
}

function incrementOf(v: unknown): number | undefined {
	return typeof v === 'object' && v !== null
		? (v as { _increment?: number })._increment
		: undefined;
}

/** `set` with `mergeFields`: the named fields are replaced whole, the others stay. */
function replaceFields(target: Data, patch: Data, fields: readonly string[]): Data {
	return applyUpdate(
		target,
		Object.fromEntries(fields.filter((f) => f in patch).map((f) => [f, patch[f]])),
	);
}

function deepMerge(target: Data, patch: Data): Data {
	const out = clone(target);
	for (const [key, value] of Object.entries(patch)) {
		const increment = incrementOf(value);
		if (isDelete(value)) delete out[key];
		else if (increment !== undefined) out[key] = ((out[key] as number) ?? 0) + increment;
		else if (
			typeof value === 'object' &&
			value !== null &&
			!Array.isArray(value) &&
			typeof out[key] === 'object' &&
			out[key] !== null &&
			!Array.isArray(out[key])
		) {
			out[key] = deepMerge(out[key] as Data, value as Data);
		} else out[key] = clone(value);
	}

	return out;
}

function valueAt(data: Data, field: string): unknown {
	if (field === '__name__') return undefined;
	let node: unknown = data;
	for (const part of field.split('.')) {
		if (typeof node !== 'object' || node === null) return undefined;
		node = (node as Data)[part];
	}

	return node;
}

function matches(data: Data, [field, value, op = '==']: Filter): boolean {
	const actual = valueAt(data, field);
	switch (op) {
		case '==':
			return actual === value;
		case 'in':
			return Array.isArray(value) && value.includes(actual);
		case 'array-contains':
			return Array.isArray(actual) && actual.includes(value);
		case '>=':
			return typeof actual === typeof value && (actual as number) >= (value as number);
		case '>':
			return typeof actual === typeof value && (actual as number) > (value as number);
		case '<=':
			return typeof actual === typeof value && (actual as number) <= (value as number);
		case '<':
			return typeof actual === typeof value && (actual as number) < (value as number);
		default:
			throw new Error(`fakeFirestore: unsupported op ${op}`);
	}
}

/** Docs directly in `collection` (a path of odd depth: 'a' or 'a/x/b'). */
function inCollection(path: string, collection: string): boolean {
	return (
		path.startsWith(`${collection}/`) && path.split('/').length === collection.split('/').length + 1
	);
}

export class FakeFirestore {
	readonly docs = new Map<string, Data>();
	/**
	 * Opt in: run transactions one after another, which is what Firestore's serializable
	 * isolation gives (a conflicting transaction is retried against the committed state).
	 * Off by default: the fake otherwise lets parallel transactions read before either writes.
	 */
	serializeTransactions = false;
	/** Versions of the docs, by the object that is stored: every write stores a new one. */
	private readonly versions = new WeakMap<Data, number>();
	private lastVersion = 0;
	private txQueue: Promise<unknown> = Promise.resolve();
	/** When each doc was made: kept across later writes, as the server keeps it. */
	private readonly createTimes = new Map<string, number>();
	private lastCreated = 0;

	private born(path: string): void {
		if (!this.docs.has(path)) this.createTimes.set(path, ++this.lastCreated);
	}

	setCreateTime(path: string, millis: number | undefined): void {
		if (millis === undefined) this.createTimes.delete(path);
		else this.createTimes.set(path, millis);
	}

	seed(path: string, data: Data): void {
		this.born(path);
		this.docs.set(path, clone(data));
	}

	read(path: string): Data | undefined {
		return clone(this.docs.get(path));
	}

	list(collection: string): Data[] {
		return [...this.docs.entries()]
			.filter(([p]) => inCollection(p, collection))
			.map(([, d]) => clone(d));
	}

	private versionOf(path: string): number {
		const doc = this.docs.get(path);
		if (!doc) return 0;
		const known = this.versions.get(doc);
		if (known !== undefined) return known;
		this.versions.set(doc, ++this.lastVersion);

		return this.lastVersion;
	}

	/** Throws as Firestore does when the doc changed since it was read. */
	private require(path: string, { lastUpdateTime }: Precondition = {}): void {
		if (lastUpdateTime !== undefined && lastUpdateTime !== this.versionOf(path)) {
			throw Object.assign(new Error('FAILED_PRECONDITION'), { code: 9 });
		}
	}

	private createTimeOf(path: string): FakeSnap['createTime'] {
		const millis = this.docs.has(path) ? this.createTimes.get(path) : undefined;

		return millis === undefined ? undefined : { toMillis: () => millis };
	}

	private snap(ref: FakeRef): FakeSnap {
		const data = this.docs.get(ref.path);

		return {
			id: ref.id,
			ref,
			exists: data !== undefined,
			updateTime: this.versionOf(ref.path),
			createTime: this.createTimeOf(ref.path),
			data: () => clone(data),
		};
	}

	private write(
		path: string,
		op: 'create' | 'set' | 'merge' | 'update' | 'delete',
		data?: Data,
	): void {
		const existing = this.docs.get(path);
		if (op === 'create' && existing) throw Object.assign(new Error('ALREADY_EXISTS'), { code: 6 });
		if (op === 'update' && !existing) throw Object.assign(new Error('NOT_FOUND'), { code: 5 });
		if (op !== 'delete') this.born(path);
		if (op === 'delete') this.docs.delete(path);
		else if (op === 'update') this.docs.set(path, applyUpdate(existing ?? {}, data ?? {}));
		else if (op === 'merge') this.docs.set(path, deepMerge(existing ?? {}, data ?? {}));
		else
			this.docs.set(
				path,
				applyUpdate(
					{},
					Object.fromEntries(Object.entries(data ?? {}).filter(([, v]) => !isDelete(v))),
				),
			);
	}

	private setDoc(path: string, data: Data, options?: SetOptions): void {
		if (options?.mergeFields) {
			this.born(path);
			this.docs.set(path, replaceFields(this.docs.get(path) ?? {}, data, options.mergeFields));
		} else this.write(path, options?.merge ? 'merge' : 'set', data);
	}

	doc(collection: string, id: string): FakeRef {
		const path = `${collection}/${id}`;
		const ref: FakeRef = {
			kind: 'doc',
			path,
			id,
			collection,
			get: async () => this.snap(ref),
			create: async (data) => this.write(path, 'create', data),
			set: async (data, options) => this.setDoc(path, data, options),
			update: async (data, precondition) => {
				this.require(path, precondition);
				this.write(path, 'update', data);
			},
			delete: async () => this.write(path, 'delete'),
			collectionOf: (name) => this.collectionApi(`${path}/${name}`),
			listCollections: async () => {
				const names = new Set<string>();
				for (const key of this.docs.keys()) {
					if (key.startsWith(`${path}/`)) names.add(key.slice(path.length + 1).split('/')[0]);
				}

				return [...names].map((n) => this.collectionApi(`${path}/${n}`));
			},
		};

		return ref;
	}

	query(collection: string, filters: Filter[] = [], shape: QueryShape = {}): FakeQuery {
		const q: FakeQuery = {
			kind: 'query',
			collection,
			filters,
			where: (field, op, value) => this.query(collection, [...filters, [field, value, op]], shape),
			orderBy: (field) => this.query(collection, filters, { ...shape, order: field }),
			limit: (n) => this.query(collection, filters, { ...shape, max: n }),
			startAfter: (snap) => this.query(collection, filters, { ...shape, after: snap.ref.path }),
			get: async () => {
				let entries = [...this.docs.entries()]
					.filter(([p]) => inCollection(p, collection))
					.filter(([, d]) => filters.every((f) => matches(d, f)))
					.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
				const order = shape.order;
				if (order && order !== '__name__') {
					entries = entries.sort(([pa, a], [pb, b]) => {
						const va = valueAt(a, order) as number;
						const vb = valueAt(b, order) as number;
						if (va !== vb) return va < vb ? -1 : 1;

						return pa < pb ? -1 : pa > pb ? 1 : 0;
					});
				}
				if (shape.after) {
					const at = entries.findIndex(([p]) => p === shape.after);
					entries = at >= 0 ? entries.slice(at + 1) : entries;
				}
				if (shape.max !== undefined) entries = entries.slice(0, shape.max);
				const docs = entries.map(([p]) => {
					const parts = p.split('/');

					return this.snap(this.doc(parts.slice(0, -1).join('/'), parts[parts.length - 1]));
				});

				return { docs, empty: docs.length === 0, size: docs.length };
			},
		};

		return q;
	}

	private collectionApi(name: string): FakeCollection {
		return {
			path: name,
			doc: (id: string) => {
				const ref = this.doc(name, id);

				return { ...ref, collection: ref.collectionOf, parentPath: name };
			},
			where: (field: string, op: string, value: unknown) =>
				this.query(name).where(field, op, value),
			orderBy: (field: string) => this.query(name).orderBy(field),
			limit: (n: number) => this.query(name).limit(n),
			get: () => this.query(name).get(),
		};
	}

	asFirestore(): Firestore {
		type Op = () => void;
		const makeWriter = (ops: Op[]) => ({
			create: (ref: FakeRef, data: Data) => ops.push(() => this.write(ref.path, 'create', data)),
			set: (ref: FakeRef, data: Data, options?: SetOptions) =>
				ops.push(() => this.setDoc(ref.path, data, options)),
			update: (ref: FakeRef, data: Data, precondition?: Precondition) =>
				ops.push(() => {
					this.require(ref.path, precondition);
					this.write(ref.path, 'update', data);
				}),
			delete: (ref: FakeRef) => ops.push(() => this.write(ref.path, 'delete')),
		});
		const api = {
			collection: (name: string) => this.collectionApi(name),
			getAll: async (...refs: FakeRef[]) => refs.map((r) => this.snap(r)),
			batch: () => {
				const ops: Op[] = [];
				const writer = makeWriter(ops);

				return {
					...writer,
					commit: async () => ops.forEach((op) => op()),
					get size() {
						return ops.length;
					},
				};
			},
			runTransaction: <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
				if (!this.serializeTransactions) return runOnce(fn);
				const turn = this.txQueue.then(() => runOnce(fn));
				this.txQueue = turn.catch(() => undefined);

				return turn;
			},
		};
		const runOnce = async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
			{
				const ops: Op[] = [];
				const tx = {
					...makeWriter(ops),
					get: async (target: FakeRef | FakeQuery) =>
						target.kind === 'doc' ? this.snap(target) : target.get(),
					getAll: async (...refs: FakeRef[]) => refs.map((r) => this.snap(r)),
				};
				const result = await fn(tx);
				ops.forEach((op) => op());

				return result;
			}
		};

		return api as unknown as Firestore;
	}
}
