/**
 * Makes Firestore's "release target" a no-op when the target is already gone.
 *
 * With the multi-tab cache, a tab that hands the primary role to another tab
 * releases the listeners it held for the others. The SDK documents releasing a
 * missing target as a no-op, but its code reads `null.target`. That throw
 * permanently fails the SDK's queue (INTERNAL ASSERTION FAILED, ID: b815), and
 * from then on every Firestore call on the page throws.
 *
 * Not fixed upstream as of firebase 13.5.1. The build fails if the SDK code no
 * longer matches, so a firebase upgrade cannot drop this guard silently: check
 * `localStoreReleaseTarget` then, and delete this plugin once it handles null.
 */
const FIRESTORE_BUNDLE = /@firebase\/firestore\/dist\/(?:common-[^/]+|index)\.esm\.js(?:\?.*)?$/;
const FUNCTION_HEADER = 'async function __PRIVATE_localStoreReleaseTarget(';
// `const <store> = cast(e), <targetData> = <store>.<map>.get(<id>), <mode> = ...;`
const RELEASE_TARGET_START =
	/async function __PRIVATE_localStoreReleaseTarget\([^)]*\) \{\s*const \w+ = __PRIVATE_debugCast\(\w+\), (\w+) = \w+\.\w+\.get\(\w+\)[^;]*;/;

export function guardReleaseTarget(code: string): string {
	if (!RELEASE_TARGET_START.test(code)) {
		throw new Error(
			'Firestore localStoreReleaseTarget no longer matches; review build-plugins/firestoreReleaseTargetGuard.ts',
		);
	}

	return code.replace(
		RELEASE_TARGET_START,
		(start: string, targetData: string) => `${start} if (!${targetData}) return;`,
	);
}

interface GuardPlugin {
	name: string;
	apply: 'build';
	buildStart: () => void;
	transform: (code: string, id: string) => { code: string; map: null } | null;
	generateBundle: () => void;
}

export function firestoreReleaseTargetGuard(): GuardPlugin {
	let sawFirestore = false;
	let guarded = false;

	return {
		name: 'firestore-release-target-guard',
		apply: 'build',
		buildStart() {
			sawFirestore = false;
			guarded = false;
		},
		transform(code, id) {
			if (!FIRESTORE_BUNDLE.test(id)) return null;
			sawFirestore = true;
			if (!code.includes(FUNCTION_HEADER)) return null;
			guarded = true;

			return { code: guardReleaseTarget(code), map: null };
		},
		generateBundle() {
			if (sawFirestore && !guarded) {
				throw new Error('Firestore was bundled without the release-target guard');
			}
		},
	};
}
