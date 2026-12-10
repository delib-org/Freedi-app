/** A rate-limited callable said no (pen test 2026-11-30, M-3): the person is told to wait. */
export function isTooManyTries(err: unknown): boolean {
	const code = (err as { code?: unknown } | null)?.code;

	return code === 'functions/resource-exhausted' || code === 'resource-exhausted';
}
