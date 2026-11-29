import { InferOutput, maxLength, minLength, object, pipe, regex, string } from 'valibot';

/**
 * Wire contract of `fn_joinDeleteStatementTree` (region me-west1), the Join
 * app's server-side cascade delete of a sub-question or an answer (option)
 * with everything under it. The server decides who may delete; the client
 * only names the statement.
 */

/** Longest statement id the callable accepts. Ids are UUIDs or short prefixed keys. */
export const JOIN_DELETE_STATEMENT_ID_MAX_LENGTH = 128;

/**
 * Only characters a statement id is made of. Keeps `/` (a path separator),
 * `.` and anything else that could address a different document out of the
 * id before it reaches `collection().doc()`.
 */
export const JOIN_DELETE_STATEMENT_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export const JoinDeleteStatementTreeRequestSchema = object({
	statementId: pipe(
		string(),
		minLength(1),
		maxLength(JOIN_DELETE_STATEMENT_ID_MAX_LENGTH),
		regex(JOIN_DELETE_STATEMENT_ID_PATTERN),
	),
});

export type JoinDeleteStatementTreeRequest = InferOutput<typeof JoinDeleteStatementTreeRequestSchema>;

export interface JoinDeleteStatementTreeResponse {
	/** Statement documents removed, the target included. 0 when it was already gone. */
	deleted: number;
}
