export interface MinEvaluationsInput {
  /** Minimum ratings configured for the question (question override, else survey default) */
  minEvaluationsPerQuestion: number;
  /** All options currently available on the question */
  availableOptionsCount: number;
  /** Options this participant added (they cannot rate their own) */
  userSolutionCount: number;
  /** Options this participant has rated so far */
  evaluatedCount: number;
}

/**
 * Options the participant can actually rate: everything except their own answers.
 */
export function getEvaluatableOptionsCount(
  availableOptionsCount: number,
  userSolutionCount: number
): number {
  return Math.max(0, availableOptionsCount - userSolutionCount);
}

/**
 * The participant added answers but there is nothing else to rate, so the
 * Next gate lets them through.
 */
export function isContributorOnlyMode(
  availableOptionsCount: number,
  userSolutionCount: number
): boolean {
  return userSolutionCount > 0 && getEvaluatableOptionsCount(availableOptionsCount, userSolutionCount) === 0;
}

/**
 * The minimum the Next gate asks for: never more than what can be rated.
 * When the evaluatable count is unknown, the number already rated is the
 * known upper bound.
 */
export function getEffectiveMinEvaluations({
  minEvaluationsPerQuestion,
  availableOptionsCount,
  userSolutionCount,
  evaluatedCount,
}: MinEvaluationsInput): number {
  const evaluatable = getEvaluatableOptionsCount(availableOptionsCount, userSolutionCount);
  const knownOptionsCount = evaluatable > 0 ? evaluatable : evaluatedCount;

  return knownOptionsCount > 0
    ? Math.min(minEvaluationsPerQuestion, knownOptionsCount)
    : minEvaluationsPerQuestion;
}

/**
 * How many ratings the rating screen should ask for before the next question,
 * or 0 when no minimum is enforced (skipping allowed, no minimum, or the
 * participant can only contribute).
 */
export function getRequiredRatingsToAnnounce(
  input: MinEvaluationsInput & { allowSkipping: boolean }
): number {
  if (input.allowSkipping) return 0;
  if (isContributorOnlyMode(input.availableOptionsCount, input.userSolutionCount)) return 0;

  return Math.max(0, getEffectiveMinEvaluations(input));
}
