/**
 * Consensus Calculation Utilities
 *
 * Implements the WizCol Deliberative Consensus System scoring engine.
 *
 * Core formula: C_p = μ_p - t_{α, n_p+k-1} · SEM*_p
 *
 * Key features:
 * - t-distribution multiplier for statistically calibrated confidence penalty
 * - Bayesian smoothing with k=2 phantom prior votes of 0
 * - Sample-size-aware Agreement Index: A_p = 1 - t · SEM*
 *
 * The same formula is used across:
 * - Firebase functions (evaluation)
 * - Sign app API (suggestion-evaluations)
 * - Any other consensus calculations
 */

// ============================================================================
// CONSTANTS
// ============================================================================

/** Number of phantom prior votes of 0 for Bayesian smoothing */
export const BAYESIAN_PRIOR_K = 2;

/** Confidence level for one-sided t-test (α = 0.05) */
export const CONFIDENCE_ALPHA = 0.05;

/**
 * @deprecated Use BAYESIAN_PRIOR_K instead. Kept for backward compatibility.
 */
export const FLOOR_STD_DEV = 0.5;

// ============================================================================
// t-DISTRIBUTION CRITICAL VALUES
// ============================================================================

/**
 * Lookup table for one-sided t-distribution critical values at α = 0.05.
 * Key = degrees of freedom (df), value = t_{0.05, df}.
 *
 * For df > 120, the normal approximation z_{0.05} = 1.645 is used.
 */
const T_CRITICAL_TABLE: Record<number, number> = {
  1: 6.314,
  2: 2.920,
  3: 2.353,
  4: 2.132,
  5: 2.015,
  6: 1.943,
  7: 1.895,
  8: 1.860,
  9: 1.833,
  10: 1.812,
  11: 1.796,
  12: 1.782,
  13: 1.771,
  14: 1.761,
  15: 1.753,
  16: 1.746,
  17: 1.740,
  18: 1.734,
  19: 1.729,
  20: 1.725,
  25: 1.708,
  30: 1.697,
  40: 1.684,
  50: 1.676,
  60: 1.671,
  80: 1.664,
  100: 1.660,
  120: 1.658,
};

/** Normal approximation for large df */
const Z_ALPHA_005 = 1.645;

/** Sorted df keys for interpolation */
const DF_KEYS = Object.keys(T_CRITICAL_TABLE).map(Number).sort((a, b) => a - b);

/**
 * Returns the one-sided t-distribution critical value for α = 0.05.
 * Uses lookup table with linear interpolation for intermediate df values.
 * Falls back to z = 1.645 for df > 120.
 *
 * @param df - degrees of freedom (n_p + k - 1)
 */
export function tCritical(df: number): number {
  if (df <= 0) return Z_ALPHA_005;
  if (df >= 120) return Z_ALPHA_005;

  // Exact lookup
  if (T_CRITICAL_TABLE[df] !== undefined) {
    return T_CRITICAL_TABLE[df];
  }

  // Linear interpolation between nearest table entries
  let lower = DF_KEYS[0];
  let upper = DF_KEYS[DF_KEYS.length - 1];

  for (let i = 0; i < DF_KEYS.length - 1; i++) {
    if (DF_KEYS[i] <= df && DF_KEYS[i + 1] >= df) {
      lower = DF_KEYS[i];
      upper = DF_KEYS[i + 1];
      break;
    }
  }

  const tLower = T_CRITICAL_TABLE[lower];
  const tUpper = T_CRITICAL_TABLE[upper];
  const fraction = (df - lower) / (upper - lower);

  return tLower + fraction * (tUpper - tLower);
}

// ============================================================================
// FINITE POPULATION CORRECTION
// ============================================================================

/**
 * Finite-population correction (FPC) for the standard error.
 *
 * SEM* asks "how far might the true opinion of the WORLD be from this sample?"
 * — an infinite-superpopulation question. When the stakeholders are a known,
 * finite set (a settlement's residents, a group's members, the students in a
 * classroom) that is the wrong question: once all of them have spoken the mean
 * is OBSERVED, not estimated, and the uncertainty penalty must be exactly zero.
 *
 *   fpc = √(1 − n/N),  with n/N clamped to [0, 1]
 *
 * - n = N  → 0. A census carries no sampling error, so C_p collapses to μ.
 * - n ≪ N  → 1. Recovers the uncorrected formula; a small self-selected poll
 *                stays exactly as humble as it is today.
 * - n > N  → clamped to a census. That is the GENEROUS direction and it means
 *                N is wrong, so callers should treat it as a data-quality
 *                signal rather than a normal state.
 *
 * INTEGRITY: understating N inflates consensus. With 50 respondents, declaring
 * N = 50 instead of N = 500 moves C_p from 0.424 to 0.600 (40 votes of +1, 10
 * of -1). N is a published claim about who has standing in the decision, not a
 * private tuning dial — any surface that shows an FPC-corrected score should
 * show n and N with it.
 *
 * @param numberOfEvaluators - n: how many actually evaluated
 * @param populationSize - N: how many stakeholders exist. Omit when the
 *   population is unbounded (open participation) — the result is then 1.
 */
export function finitePopulationFactor(
  numberOfEvaluators: number,
  populationSize?: number,
): number {
  if (
    populationSize === undefined ||
    !Number.isFinite(populationSize) ||
    populationSize <= 0
  ) {
    return 1;
  }

  const coverage = Math.min(1, Math.max(0, numberOfEvaluators / populationSize));

  return Math.sqrt(1 - coverage);
}

/**
 * True when n exceeds the declared stakeholder count — more people evaluated
 * than are supposed to exist. The correction clamps to a census (the generous
 * direction), so this is worth surfacing rather than silently absorbing.
 */
export function isPopulationOversubscribed(
  numberOfEvaluators: number,
  populationSize?: number,
): boolean {
  if (
    populationSize === undefined ||
    !Number.isFinite(populationSize) ||
    populationSize <= 0
  ) {
    return false;
  }

  return numberOfEvaluators > populationSize;
}

// ============================================================================
// BAYESIAN-SMOOTHED SEM (SEM*)
// ============================================================================

/**
 * Calculates the Bayesian-smoothed Standard Error of the Mean (SEM*).
 *
 * Instead of a hard floor on σ, we add k=2 phantom prior votes of 0
 * to the variance calculation. This smoothly decays as n grows.
 *
 * Formula:
 *   σ̂*²_p = [ Σe²_{i,p} - (Σe_{i,p})² / (n_p + k) ] / (n_p + k - 1)
 *   SEM*_p = σ̂*_p / √(n_p + k)
 *
 * When `populationSize` is supplied the result is additionally multiplied by
 * the finite-population correction — see {@link finitePopulationFactor}.
 *
 * @param sumEvaluations - Sum of all evaluation values (Σe_i)
 * @param sumSquaredEvaluations - Sum of squared evaluation values (Σe²_i)
 * @param numberOfEvaluators - Number of real evaluators (n_p)
 * @param populationSize - N: stakeholder count, when the population is finite
 *   and known. Omitting it is bit-identical to the uncorrected formula.
 * @returns SEM*_p (Bayesian-smoothed standard error)
 */
export function calcSmoothedSEM(
  sumEvaluations: number,
  sumSquaredEvaluations: number,
  numberOfEvaluators: number,
  populationSize?: number,
): number {
  const n = numberOfEvaluators;
  const k = BAYESIAN_PRIOR_K;

  // With no evaluators, return a high-uncertainty prior
  if (n <= 0) return 1;

  // The effective sample includes k phantom votes of 0.
  // The mean of the augmented sample:
  //   μ_aug = Σe_i / (n + k)  [since phantom votes are 0]
  // The variance is measured around that mean, Bessel-corrected:
  //   σ̂*² = [ Σe²_i - (Σe_i)² / (n + k) ] / (n + k - 1)
  // Without the subtraction it would be the spread around ZERO, and six votes
  // of +1 would look as divided as a 3/3 split.
  // The clamp absorbs rounding, and stored sums whose squares are incomplete.

  const denomDf = n + k - 1; // degrees of freedom for variance
  const smoothedVariance = Math.max(
    0,
    (sumSquaredEvaluations - (sumEvaluations * sumEvaluations) / (n + k)) / denomDf,
  );
  const smoothedStdDev = Math.sqrt(smoothedVariance);

  // SEM* = σ̂* / √(n + k)
  const sem = smoothedStdDev / Math.sqrt(n + k);

  // Return BEFORE any further arithmetic when no population is declared —
  // not `sem * 1`. Every existing caller (MC, Sign, the main app, condensation)
  // passes three arguments, and their stored scores must not shift by even one
  // float ULP because this parameter was added.
  if (populationSize === undefined) return sem;

  return sem * finitePopulationFactor(n, populationSize);
}

/**
 * @deprecated Use calcSmoothedSEM instead.
 * Kept for backward compatibility with code that imports calcStandardError.
 */
export function calcStandardError(
  sumEvaluations: number,
  sumSquaredEvaluations: number,
  numberOfEvaluators: number,
  populationSize?: number,
): number {
  return calcSmoothedSEM(
    sumEvaluations,
    sumSquaredEvaluations,
    numberOfEvaluators,
    populationSize,
  );
}

// ============================================================================
// CONSENSUS SCORE (C_p)
// ============================================================================

/**
 * Calculates consensus score using the WizCol formula:
 *
 *   C_p = μ_p - t_{α, n_p+k-1} · SEM*_p
 *
 * The t-distribution multiplier provides a statistically calibrated
 * confidence penalty. Small samples face heavy penalty via heavy-tailed
 * t-values; large samples converge to the normal critical value.
 *
 * Bayesian smoothing (k=2 phantom priors) prevents small unanimous
 * samples from claiming zero variance: three votes of +1 score 0.478, not 1.
 *
 * When `populationSize` is supplied the confidence penalty additionally shrinks
 * with coverage, reaching exactly zero at a census — see
 * {@link finitePopulationFactor}. Note this removes SAMPLING uncertainty only.
 * At a census C_p is the plain mean, so a class of 15 that splits 8-for /
 * 7-against scores 0.067. Counting everyone does not turn a split into support.
 *
 * @param sumEvaluations - Sum of all evaluation values
 * @param sumSquaredEvaluations - Sum of squared evaluation values (Σe²_i)
 * @param numberOfEvaluators - Number of evaluators
 * @param populationSize - N: stakeholder count, when the population is finite
 *   and known. Omitting it is bit-identical to the uncorrected formula.
 * @returns Consensus score C_p (confidence-adjusted)
 */
export function calcAgreement(
  sumEvaluations: number,
  sumSquaredEvaluations: number,
  numberOfEvaluators: number,
  populationSize?: number,
): number {
  if (numberOfEvaluators === 0) return 0;

  const n = numberOfEvaluators;
  const k = BAYESIAN_PRIOR_K;

  // Mean sentiment μ_p
  const mean = sumEvaluations / n;

  // Bayesian-smoothed SEM*, finite-population corrected when N is known
  const sem = calcSmoothedSEM(sumEvaluations, sumSquaredEvaluations, n, populationSize);

  // t-distribution critical value with df = n + k - 1
  const df = n + k - 1;
  const t = tCritical(df);

  // C_p = μ_p - t · SEM*
  const penalty = t * sem;

  // Bound so result stays within [-1, 1]
  const availableRange = mean + 1;
  const boundedPenalty = Math.min(penalty, availableRange);

  return mean - boundedPenalty;
}

/**
 * Calculates consensus score for binary evaluations (+1/-1 votes).
 *
 * @param positiveEvaluations - Number of +1 votes
 * @param negativeEvaluations - Number of -1 votes
 * @param populationSize - N: stakeholder count, when known. Omitting it is
 *   bit-identical to the uncorrected formula.
 * @returns Consensus score (confidence-adjusted)
 */
export function calcBinaryConsensus(
  positiveEvaluations: number,
  negativeEvaluations: number,
  populationSize?: number,
): number {
  const numberOfEvaluators = positiveEvaluations + negativeEvaluations;
  if (numberOfEvaluators === 0) return 0;

  const sumEvaluations = positiveEvaluations - negativeEvaluations;
  const sumSquaredEvaluations = positiveEvaluations + negativeEvaluations; // 1² = (-1)² = 1

  return calcAgreement(
    sumEvaluations,
    sumSquaredEvaluations,
    numberOfEvaluators,
    populationSize,
  );
}

// ============================================================================
// MEAN SENTIMENT (μ_p) — companion metric
// ============================================================================

/**
 * Calculates the raw mean sentiment μ_p.
 *
 * This is the unbiased answer to "what does the community think?"
 * It is a descriptive statistic, not a ranking tool.
 *
 * @param sumEvaluations - Sum of all evaluation values
 * @param numberOfEvaluators - Number of evaluators
 * @returns Mean sentiment in [-1, 1]
 */
export function calcMeanSentiment(
  sumEvaluations: number,
  numberOfEvaluators: number,
): number {
  if (numberOfEvaluators <= 0) return 0;

  return sumEvaluations / numberOfEvaluators;
}

// ============================================================================
// AGREEMENT INDEX (A_p) — companion metric
// ============================================================================

/** Default sampling quality for self-selected (open) participation */
export const DEFAULT_SAMPLING_QUALITY = 0.3;

/** Calibration constant for confidence index formula */
export const CONFIDENCE_CALIBRATION_CONSTANT = 5;

/**
 * Calculates the Agreement Index A_p: evaluator alignment + sample reliability.
 *
 * Formula: A_p = 1 - t_{α, n_p+k-1} · SEM*_p
 *
 * A_p ∈ [0, 1] is sample-size sensitive by design:
 * - 3 votes all +1 → A_p ≈ 0.48 (small sample can't claim high confidence)
 * - 1000 votes, 990 positive → A_p ≈ 0.99 (earned through evaluations)
 *
 * @param sumEvaluations - Sum of all evaluation values (Σe_i)
 * @param sumSquaredEvaluations - Sum of squared evaluation values (Σe²_i)
 * @param numberOfEvaluators - Number of evaluators (n_p)
 * @param populationSize - N: stakeholder count, when known. At a census the
 *   sample is perfectly reliable, so the index reaches 1. Omitting it is
 *   bit-identical to the uncorrected formula.
 * @returns Agreement index in [0, 1]. 1 = high agreement + reliable sample
 */
export function calcAgreementIndex(
  sumEvaluations: number,
  sumSquaredEvaluations: number,
  numberOfEvaluators: number,
  populationSize?: number,
): number {
  if (numberOfEvaluators <= 0) return 0;

  const n = numberOfEvaluators;
  const k = BAYESIAN_PRIOR_K;

  const sem = calcSmoothedSEM(sumEvaluations, sumSquaredEvaluations, n, populationSize);
  const df = n + k - 1;
  const t = tCritical(df);

  return Math.max(0, Math.min(1, 1 - t * sem));
}

/**
 * Calculates simple Like-mindedness: how similar evaluators' opinions are (0-1).
 *
 * Formula: L_p = 1 - SEM*_p
 *
 * This is the user-facing metric — intuitive and easy to understand.
 * Unlike calcAgreementIndex, it does NOT apply the t-distribution penalty,
 * so it reflects raw opinion similarity without confidence adjustment.
 *
 * DELIBERATELY takes no `populationSize`, and this is not an oversight: the
 * finite-population correction removes SAMPLING error, and this is not a
 * sampling quantity. Applying the FPC would make a perfectly split group that
 * everyone voted in report 1.0, the exact opposite of the truth. "How divided
 * are they" must stay independent of "how many of them we heard from".
 *
 * CAVEAT: this does not detect polarisation in a large group. At equal n a
 * united group does score higher than a split one (six votes of +1 → 0.84, a
 * 3-3 split of ±1 → 0.67). But SEM* shrinks as n grows, whatever the votes say:
 * a 500-500 split of ±1 → 0.97. C_p has the same limit: its penalty also fades
 * with n, and at a census it is the plain mean. To see whether a large group is
 * divided, look at the distribution of its votes, not at any number here.
 *
 * @param sumEvaluations - Sum of all evaluation values (Σe_i)
 * @param sumSquaredEvaluations - Sum of squared evaluation values (Σe²_i)
 * @param numberOfEvaluators - Number of evaluators (n_p)
 * @returns Like-mindedness in [0, 1]. Comparable only between groups of similar
 *   size: a small group that voted as one stays below 1 (the phantom votes)
 */
export function calcLikeMindedness(
  sumEvaluations: number,
  sumSquaredEvaluations: number,
  numberOfEvaluators: number,
): number {
  if (numberOfEvaluators <= 0) return 0;

  const sem = calcSmoothedSEM(sumEvaluations, sumSquaredEvaluations, numberOfEvaluators);

  return Math.max(0, Math.min(1, 1 - sem));
}

/**
 * Calculates the Confidence Index: how representative the sample is (0-1).
 *
 * Formula: Γ = (n·q) / (n·q + c·ln(N)·(N-n)/(N-1))
 *
 * Note: The WizCol paper's A_p already encodes sample-size sensitivity,
 * so this index is supplementary for cases where population size is known.
 *
 * @param numberOfEvaluators - n: number of evaluators
 * @param targetPopulation - N: target population size
 * @param samplingQuality - q: sampling quality (0-1]
 * @param calibrationConstant - c: calibration constant (default 5)
 * @returns Confidence index in range [0, 1]
 */
export function calcConfidenceIndex(
  numberOfEvaluators: number,
  targetPopulation: number,
  samplingQuality: number,
  calibrationConstant: number = CONFIDENCE_CALIBRATION_CONSTANT,
): number {
  if (numberOfEvaluators <= 0) return 0;
  if (targetPopulation <= 1) return 1;
  if (numberOfEvaluators >= targetPopulation) return 1;

  const nq = numberOfEvaluators * samplingQuality;
  const lnN = Math.log(targetPopulation);
  const denominator = nq + calibrationConstant * lnN * (targetPopulation - numberOfEvaluators) / (targetPopulation - 1);

  if (denominator <= 0) return 0;

  return Math.max(0, Math.min(1, nq / denominator));
}

// ============================================================================
// CONSENSUS THRESHOLD HELPERS
// ============================================================================

/** Default threshold for automatic paragraph removal */
export const DEFAULT_REMOVAL_THRESHOLD = -0.4;

/** Default threshold for automatic paragraph addition */
export const DEFAULT_ADDITION_THRESHOLD = 0.4;

/** Default minimum evaluators required for automatic removal, and to show a result at all */
export const DEFAULT_MIN_EVALUATORS = 3;

/**
 * Default minimum evaluators required for automatic addition.
 * Three united votes score 0.478, above the addition threshold, but three people are too few to
 * change a document by themselves. Seven is also where a united group used to reach 0.4 when
 * the variance was measured around zero.
 */
export const DEFAULT_ADDITION_MIN_EVALUATORS = 7;

/**
 * How many evaluators an automatic addition needs in one document.
 *
 * `minEvaluators` used to serve removal and addition together, and the settings panel saved its
 * default of 3 in every document, so a low value there is not a choice about additions. A
 * stricter one is kept.
 */
export function resolveAdditionMinEvaluators(
  settings: { minEvaluators?: number; additionMinEvaluators?: number } | undefined
): number {
  return (
    settings?.additionMinEvaluators ??
    Math.max(settings?.minEvaluators ?? 0, DEFAULT_ADDITION_MIN_EVALUATORS)
  );
}

/**
 * Checks if a paragraph's consensus meets the automatic removal threshold.
 *
 * A paragraph is eligible for removal when its consensus score drops below
 * the removal threshold AND enough evaluators have participated.
 *
 * @param consensus - Current consensus score of the paragraph
 * @param evaluatorCount - Number of evaluators who voted
 * @param removalThreshold - Threshold below which removal triggers (default: -0.4)
 * @param minEvaluators - Minimum evaluators required (default: 3)
 * @returns true if the paragraph should be auto-removed
 */
export function meetsRemovalThreshold(
  consensus: number,
  evaluatorCount: number,
  removalThreshold: number = DEFAULT_REMOVAL_THRESHOLD,
  minEvaluators: number = DEFAULT_MIN_EVALUATORS
): boolean {
  return consensus <= removalThreshold && evaluatorCount >= minEvaluators;
}

/**
 * Checks if a suggestion's consensus meets the automatic addition threshold.
 *
 * A suggestion on an insertion point is eligible for addition when its
 * consensus score exceeds the addition threshold AND enough evaluators
 * have participated.
 *
 * @param consensus - Current consensus score of the suggestion
 * @param evaluatorCount - Number of evaluators who voted
 * @param additionThreshold - Threshold above which addition triggers (default: 0.4)
 * @param minEvaluators - Minimum evaluators required (default: 7)
 * @returns true if the suggestion should be auto-added as a new paragraph
 */
export function meetsAdditionThreshold(
  consensus: number,
  evaluatorCount: number,
  additionThreshold: number = DEFAULT_ADDITION_THRESHOLD,
  minEvaluators: number = DEFAULT_ADDITION_MIN_EVALUATORS
): boolean {
  return consensus >= additionThreshold && evaluatorCount >= minEvaluators;
}
