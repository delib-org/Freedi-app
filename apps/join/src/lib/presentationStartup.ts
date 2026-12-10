export type StartupOutcome = 'started' | 'skipped' | 'disposed';

/** Run the async preparation of a screen, then start it only if the screen is
 *  still mounted. `prepare` resolves true when the screen may start (e.g. the
 *  viewer is an admin). `start` creates the subscriptions and returns their
 *  teardown. If the screen was left during `prepare`, nothing is started, so
 *  nothing leaks past `onremove`. */
export async function startWhenStillMounted(
	isDisposed: () => boolean,
	prepare: () => Promise<boolean>,
	start: () => () => void,
	onStarted: (teardown: () => void) => void,
): Promise<StartupOutcome> {
	const mayStart = await prepare();
	if (isDisposed()) return 'disposed';
	if (!mayStart) return 'skipped';

	const teardown = start();
	if (isDisposed()) {
		// Left while `start` ran: release what it just created.
		teardown();

		return 'disposed';
	}
	onStarted(teardown);

	return 'started';
}
