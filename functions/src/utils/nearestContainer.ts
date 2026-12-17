import type { Firestore } from 'firebase-admin/firestore';
import { Collections, Statement, isContainer } from '@freedi/shared-types';

const TOP = 'top';

/** parentId hops walked before giving up, so a damaged tree cannot cost unbounded reads. */
export const MAX_LEVELS_TO_CONTAINER = 10;

type Level = Pick<Statement, 'statementId' | 'parentId' | 'statementType'> &
	Partial<Pick<Statement, 'isDocument'>>;

/** True for an update that turns an answer or a message into a question, space or document. */
export function becameContainer(before?: Statement, after?: Statement): boolean {
	return before !== undefined && after !== undefined && !isContainer(before) && isContainer(after);
}

interface Climb {
	/** The levels above, nearest first, up to and including the container when there is one. */
	ids: string[];
	containerId?: string;
}

/**
 * Walks `parentId` up from a statement to the first container above it:
 * `parents` is often only the top and the direct parent. A loop or a missing
 * level ends the walk with what was found so far.
 */
async function climbToContainer(firestore: Firestore, statement: Level): Promise<Climb> {
	const ids: string[] = [];
	const seen = new Set<string>([statement.statementId]);
	let { parentId } = statement;

	while (ids.length < MAX_LEVELS_TO_CONTAINER) {
		if (!parentId || parentId === TOP || seen.has(parentId)) break;
		const snap = await firestore.collection(Collections.statements).doc(parentId).get();
		if (!snap.exists) break;
		const level = snap.data() as Statement;
		seen.add(parentId);
		ids.push(parentId);
		if (isContainer(level)) return { ids, containerId: parentId };
		({ parentId } = level);
	}

	return { ids };
}

/**
 * The ids above an item, nearest first, ending with its nearest question, space
 * or document. Empty for a container, which answers for itself.
 */
export async function levelsUpToContainer(
	firestore: Firestore,
	statement: Level,
): Promise<string[]> {
	return isContainer(statement) ? [] : (await climbToContainer(firestore, statement)).ids;
}

/** The nearest question, space or document strictly above a statement. */
export async function nearestContainerAbove(
	firestore: Firestore,
	statement: Level,
): Promise<string | undefined> {
	return (await climbToContainer(firestore, statement)).containerId;
}
