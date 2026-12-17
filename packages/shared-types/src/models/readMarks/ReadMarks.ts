import { object, string, number, record, InferOutput } from 'valibot';

const TOP_PARENT = 'top';

/** Most statements one person's marks for one space may name; the oldest give way. firestore.rules repeats it. */
export const MAX_READ_MARKS = 2000;

/** How far one person has read one statement. */
export const ReadMarkSchema = object({
	count: number(), // the statement's descendantMessageCount when the person last saw it
	at: number(), // ms, when that was; decides which mark is dropped at the cap
});

export type ReadMark = InferOutput<typeof ReadMarkSchema>;

/**
 * What one person has read in one space: one document, so opening the space
 * costs one read however many answers it holds. The space itself keeps its mark
 * on the person's subscription (`seenMessageCount`), which Home already loads.
 *
 * Document id: `{userId}--{topParentId}`.
 */
export const ReadMarksSchema = object({
	userId: string(),
	topParentId: string(),
	seen: record(string(), ReadMarkSchema), // statementId -> mark
	lastUpdate: number(), // ms
});

export type ReadMarks = InferOutput<typeof ReadMarksSchema>;

export function getReadMarksId(userId: string, topParentId: string): string {
	return `${userId}--${topParentId}`;
}

interface PlaceInSpace {
	statementId: string;
	parentId?: string;
	topParentId?: string;
}

/**
 * The space whose read marks name this statement, or undefined for a top-level
 * statement, whose mark is on the person's subscription.
 */
export function readMarksSpaceOf({
	statementId,
	parentId,
	topParentId,
}: PlaceInSpace): string | undefined {
	const isTopLevel =
		parentId === TOP_PARENT || topParentId === TOP_PARENT || topParentId === statementId;

	return isTopLevel ? undefined : topParentId || undefined;
}

/** The ids to drop, oldest first, so that adding `addedId` keeps the marks within the cap. */
export function readMarksToDrop(
	seen: Readonly<Record<string, ReadMark>>,
	addedId: string,
	max: number = MAX_READ_MARKS,
): string[] {
	const ids = Object.keys(seen).filter((id) => id !== addedId);
	const excess = ids.length + 1 - max;
	if (excess <= 0) return [];

	return ids.sort((a, b) => seen[a].at - seen[b].at).slice(0, excess);
}
