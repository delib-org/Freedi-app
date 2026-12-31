import { ancestorIdsOf, appOfStatement, Collections } from '@freedi/shared-types';
import type { ActivityStatement, PlatformApp } from '@freedi/shared-types';
import { collection, db, getDocs, query, where } from './firebase';

/** Firestore takes at most this many values in one `in`. */
const IDS_PER_QUERY = 30;

const ancestors = new Map<string, ActivityStatement | null>();

/** Loads what stands above these statements; most apps, Class too, leave no tag on what is written. */
export async function loadAppsOf(statements: readonly ActivityStatement[]): Promise<void> {
	const missing = [...new Set(statements.flatMap(ancestorIdsOf))].filter(
		(id) => !ancestors.has(id),
	);
	const chunks: string[][] = [];
	for (let start = 0; start < missing.length; start += IDS_PER_QUERY) {
		chunks.push(missing.slice(start, start + IDS_PER_QUERY));
	}

	await Promise.all(
		chunks.map(async (ids) => {
			const found = await getDocs(
				query(collection(db, Collections.statements), where('statementId', 'in', ids)),
			);
			ids.forEach((id) => ancestors.set(id, null));
			found.forEach((entry) => ancestors.set(entry.id, entry.data() as ActivityStatement));
		}),
	);
}

/** The app a statement was written in, or null until `loadAppsOf` has answered for it. */
export function appOf(statement: ActivityStatement): PlatformApp | null {
	const ids = ancestorIdsOf(statement);
	if (!ids.every((id) => ancestors.has(id))) return null;

	return appOfStatement(
		statement,
		ids.flatMap((id) => ancestors.get(id) ?? []),
	);
}
