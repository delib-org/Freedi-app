/**
 * How the answer list tells "the reader re-sorted" apart from "live votes
 * nudged the ranking". Both reorder the cards through the same FLIP glide;
 * only a re-sort the reader asked for gets the extra lift, so it is felt.
 */

/**
 * What every Flipper in the answer list passes down as `decisionData`: the
 * ordering intent (sort, random seed, manual order, layers) its shown order
 * was applied under.
 */
export interface ResortDecision {
	resortKey: string;
}

function readKey(value: unknown): string | undefined {
	if (typeof value !== 'object' || value === null || !('resortKey' in value)) return undefined;
	const { resortKey } = value as ResortDecision;

	return typeof resortKey === 'string' ? resortKey : undefined;
}

/** True when this FLIP was caused by the reader picking a new ordering. */
export function isResort(decision?: { previous?: unknown; current?: unknown }): boolean {
	const previous = readKey(decision?.previous);
	const current = readKey(decision?.current);

	return previous !== undefined && current !== undefined && previous !== current;
}
