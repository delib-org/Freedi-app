/** In a file of its own, so that a test does not wait. */
export const pause = (ms: number): Promise<void> =>
	ms > 0 ? new Promise((done) => setTimeout(done, ms)) : Promise.resolve();
