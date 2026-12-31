/**
 * The rules take some writes only while the class stands at one moment of the game. A write that
 * crosses with the end of that moment is refused, which is no failure.
 */

/** By now a phone knows that the class moved on, if that is why a write was refused. */
const REFUSAL_CHECK_MS = 3_000;

const isRefused = (error: unknown): boolean =>
	(error as { code?: unknown } | null)?.code === 'permission-denied';

/** Reports a failed write at once, and a refused one only if the class is still at that moment. */
export function reportUnlessOver(
	error: unknown,
	isStillOpen: () => boolean,
	report: (error: unknown) => void,
): void {
	if (!isRefused(error)) {
		report(error);

		return;
	}
	setTimeout(() => {
		if (isStillOpen()) report(error);
	}, REFUSAL_CHECK_MS);
}
