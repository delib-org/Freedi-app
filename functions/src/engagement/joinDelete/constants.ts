/** Limits of `fn_joinDeleteStatementTree`. Each one bounds reads or writes a single call can cost. */

/** parentId hops walked up from the target when looking for an admin subscription. */
export const MAX_ANCESTOR_LEVELS = 10;

/**
 * Most ancestor ids whose subscription is read (parentId chain plus the
 * `parents` / `topParentId` each level lists). Bounds the `getAll` size.
 */
export const MAX_ANCESTOR_IDS = 30;

/**
 * Levels below the target that are deleted. Join writes three under a
 * sub-question (answers and paragraphs, chat, chat paragraphs) and two under an
 * answer; one level of margin. Anything deeper is refused, not half deleted.
 */
export const MAX_TREE_DEPTH = 4;

/** Most documents one call deletes, the target included. A bigger tree is refused. */
export const MAX_TREE_DOCS = 10_000;

/** Firestore's limit on writes in one batch. */
export const WRITE_BATCH_SIZE = 500;

/** Firestore's limit on values in an `in` filter. */
export const PARENTS_PER_QUERY = 30;

/** The parentId a root statement carries. */
export const ROOT_PARENT_ID = 'top';
