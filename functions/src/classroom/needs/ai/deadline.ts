/** Thrown when a model call did not answer inside our own deadline. */
export class DeadlineError extends Error {
	constructor(public readonly deadlineMs: number) {
		super(`No answer within ${deadlineMs} ms`);
		this.name = 'DeadlineError';
	}
}

/**
 * `callLLM` has no timeout of its own and may wait through several rate-limit
 * retries, so every call of the game runs against a deadline of ours. The late
 * call is not cancelled, only ignored; a late rejection is swallowed by the race.
 */
export async function withDeadline<T>(work: Promise<T>, deadlineMs: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => reject(new DeadlineError(deadlineMs)), deadlineMs);
	});

	try {
		return await Promise.race([work, late]);
	} finally {
		clearTimeout(timer);
	}
}
