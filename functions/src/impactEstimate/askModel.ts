import { EstimateTimeoutError, ModelAnswerError } from './types';
import type { AskModel, ModelPrompt } from './types';

/**
 * One step of the pipeline: ask the model, read its answer, and try once more
 * when the call or the answer is broken. Every attempt has its own time limit.
 */

const ATTEMPTS = 2; // the first try and no more than one retry

/** Reject after `ms`, so a slow model cannot hold a classroom's estimate open. */
export function withTimeout<T>(work: Promise<T>, ms: number, step: string): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const limit = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new EstimateTimeoutError(step)), ms);
	});

	return Promise.race([work, limit]).finally(() => {
		if (timer) clearTimeout(timer);
	});
}

export interface ModelStep<T> {
	name: string;
	prompt: ModelPrompt;
	timeoutMs: number;
	/** Turn the raw answer into the step's result; throws `ModelAnswerError` on a bad shape. */
	read: (raw: string) => T;
}

export async function runModelStep<T>(ask: AskModel, step: ModelStep<T>): Promise<T> {
	let lastError: unknown = new ModelAnswerError(`${step.name} was not asked`);
	for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
		try {
			return step.read(await withTimeout(ask(step.prompt), step.timeoutMs, step.name));
		} catch (error) {
			lastError = error;
		}
	}
	throw lastError;
}
