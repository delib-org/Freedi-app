import type { Firestore } from 'firebase-admin/firestore';
import { Collections, Statement, isContainer } from '@freedi/shared-types';

const TOP = 'top';

/** parentId hops walked before giving up, so a damaged tree cannot cost unbounded reads. */
export const MAX_LEVELS_TO_CONTAINER = 10;

type Level = Pick<Statement, 'statementId' | 'parentId' | 'statementType'> &
	Partial<Pick<Statement, 'isDocument'>>;

/**
 * The ids above an item, nearest first, ending with its nearest question, space
 * or document. Empty for a container, which answers for itself. Walks `parentId`:
 * `parents` is often only the top and the direct parent. A loop or a missing
 * level ends the walk with what was found so far.
 */
export async function levelsUpToContainer(
	firestore: Firestore,
	statement: Level,
): Promise<string[]> {
	const ids: string[] = [];
	const seen = new Set<string>([statement.statementId]);
	let level: Level = statement;

	while (!isContainer(level) && ids.length < MAX_LEVELS_TO_CONTAINER) {
		const { parentId } = level;
		if (!parentId || parentId === TOP || seen.has(parentId)) break;
		const snap = await firestore.collection(Collections.statements).doc(parentId).get();
		if (!snap.exists) break;
		seen.add(parentId);
		ids.push(parentId);
		level = { ...(snap.data() as Statement), statementId: parentId };
	}

	return ids;
}
