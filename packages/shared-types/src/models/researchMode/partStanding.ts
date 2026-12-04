/**
 * Premises: claims that must hold for a wording to hold. A refuted one blocks
 * the wording; it changes no score, and one that holds adds nothing: being
 * necessary is not support. So a long sentence, or a premise said twice, is not
 * punished for it.
 */

/** Two clear rejections reach it, one does not. */
export const PREMISE_REFUTED_AT_MOST = 0.2;

export interface PremiseStanding {
	/** P(theta > 0.5) of the premise itself. */
	stands: number;
	/** People who said true or not true, and not "not needed" for this wording. */
	judged: number;
	/** People who said that this wording does not need it. */
	notNeeded: number;
}

/** Most of those who answered say the wording does without it: then it does nothing. */
export function isPartNeeded({ judged, notNeeded }: Omit<PremiseStanding, 'stands'>): boolean {
	return notNeeded <= judged;
}

export function isPartBlocking(premise: PremiseStanding): boolean {
	return isPartNeeded(premise) && premise.stands <= PREMISE_REFUTED_AT_MOST;
}
