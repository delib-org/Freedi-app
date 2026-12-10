import { HttpsError } from 'firebase-functions/v2/https';
import { safeParse, type GenericSchema, type InferOutput } from 'valibot';
import { logError } from '../../utils/errorHandling';

/**
 * Small helpers every Studio process callable shares.
 *
 * Callable payloads cross JSON, so an "absent" optional field can arrive as
 * `null`. The wire contract (`studioProcessCallables.ts`) accepts both; this is
 * the one place the two spellings are folded together.
 */

/** `null` is "absent": the single conversion every callable uses. */
export function nullToUndefined<T>(value: T | null | undefined): T | undefined {
	return value === null ? undefined : value;
}

/** Most path parts shown in an invalid-argument message. */
const MAX_ISSUE_PATH_PARTS = 4;

/**
 * Validates a request body with the shared contract schema. A failure names the
 * offending field but never echoes the value (it may be text the caller typed).
 */
export function parseRequest<TSchema extends GenericSchema>(
	schema: TSchema,
	data: unknown,
): InferOutput<TSchema> {
	const result = safeParse(schema, data ?? {});
	if (result.success) return result.output;

	const first = result.issues[0];
	const path = (first.path ?? [])
		.slice(0, MAX_ISSUE_PATH_PARTS)
		.map((part) => String(part.key))
		.join('.');
	throw new HttpsError('invalid-argument', `Invalid request: ${path || 'body'}`);
}

export interface ProcessCallContext {
	userId?: string;
	organizationId?: string;
	processId?: string;
}

/**
 * Runs a callable body. An HttpsError is the caller's answer and passes through;
 * anything else is a bug or an outage, so it is logged with context and the
 * caller gets a generic `internal` (no internals leak).
 */
export async function runProcessCallable<T>(
	operation: string,
	context: ProcessCallContext,
	body: () => Promise<T>,
): Promise<T> {
	try {
		return await body();
	} catch (error) {
		if (error instanceof HttpsError) throw error;
		logError(error, {
			operation,
			userId: context.userId,
			metadata: { organizationId: context.organizationId, processId: context.processId },
		});
		throw new HttpsError('internal', 'Something went wrong. Please try again.');
	}
}

/** Trim a caller-typed string. */
export function cleanText(value: string): string {
	return value.trim();
}
