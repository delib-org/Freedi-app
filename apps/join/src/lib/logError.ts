import { captureException } from '@/lib/sentry';

export interface ErrorContext {
	/** Module and function, e.g. `EditableTitle.commit`. */
	operation: string;
	statementId?: string;
	metadata?: Record<string, unknown>;
}

/** Structured error log: console line with context plus a Sentry report. */
export function logError(error: unknown, context: ErrorContext): void {
	console.error(`[${context.operation}]`, error, context);
	captureException(error, { ...context });
}
