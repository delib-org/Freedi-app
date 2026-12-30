import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import {
	firestoreReleaseTargetGuard,
	guardReleaseTarget,
} from '../../../build-plugins/firestoreReleaseTargetGuard';

const HEADER = 'async function __PRIVATE_localStoreReleaseTarget(';
const DIST = join(process.cwd(), 'node_modules/@firebase/firestore/dist');

type ReleaseTarget = (store: unknown, targetId: number, keepData: boolean) => Promise<void>;

/** The function as shipped in the installed SDK. */
function readSdkFunction(): { id: string; source: string } {
	for (const file of readdirSync(DIST).filter((name) => name.endsWith('.esm.js'))) {
		const code = readFileSync(join(DIST, file), 'utf8');
		const start = code.indexOf(HEADER);
		if (start >= 0) {
			return { id: join(DIST, file), source: code.slice(start, code.indexOf('\n}', start) + 2) };
		}
	}
	throw new Error('localStoreReleaseTarget not found in the installed Firestore SDK');
}

function compile(source: string): ReleaseTarget {
	return new Function(
		'__PRIVATE_debugCast',
		`${source}; return __PRIVATE_localStoreReleaseTarget;`,
	)((value: unknown) => value) as ReleaseTarget;
}

/** A local store in which every target lookup finds `targetData`. */
function storeWith(targetData: object | null) {
	const removed = jest.fn();
	const map = { get: () => targetData, remove: () => map, delete: removed };

	return { store: new Proxy({}, { get: () => map, set: () => true }), removed };
}

describe('firestoreReleaseTargetGuard', () => {
	const { id, source } = readSdkFunction();

	it('reproduces the crash in the unguarded SDK', async () => {
		await expect(compile(source)(storeWith(null).store, 2, true)).rejects.toThrow(/null/);
	});

	it('releases a missing target as a no-op', async () => {
		const release = compile(guardReleaseTarget(source));
		await expect(release(storeWith(null).store, 2, true)).resolves.toBeUndefined();
	});

	it('still releases a target that exists', async () => {
		const { store, removed } = storeWith({ target: 'rooms' });
		await compile(guardReleaseTarget(source))(store, 2, true);
		expect(removed).toHaveBeenCalledWith('rooms');
	});

	it('patches the SDK file and leaves others alone', () => {
		const plugin = firestoreReleaseTargetGuard();
		expect(plugin.transform(source, '/src/App.tsx')).toBeNull();
		expect(plugin.transform(source, id)?.code).not.toBe(source);
		expect(() => plugin.generateBundle()).not.toThrow();
	});

	it('fails the build when the SDK code changed', () => {
		expect(() => guardReleaseTarget(`${HEADER}a) {}`)).toThrow(/no longer matches/);
		const plugin = firestoreReleaseTargetGuard();
		plugin.transform('export {}', id);
		expect(() => plugin.generateBundle()).toThrow(/without/);
	});
});
