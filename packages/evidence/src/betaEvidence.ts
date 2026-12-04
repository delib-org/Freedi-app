/**
 * Beta evidence model (Sign Research Mode), version `beta-evidence-v2`.
 *
 * Two quantities, never mixed:
 *  - Corroboration C in [0,1]: which tests a wording has survived. It comes
 *    only from the critiques and strengthenings below it.
 *  - Evaluation E in [-1,1]: how much people want the wording. It never enters C.
 *
 * Popperian: an argument nobody examined changes nothing; surviving a critique
 * raises a wording, but less than a standing critique lowers it; nothing is
 * fully refuted or fully proved. A strengthening that fails leaves its parent
 * where it was. Bayesian: every node is a Beta posterior, so influence grows
 * gradually with the number of examiners.
 *
 * v2: arguments that make the same point count once; see sameArgument.ts.
 *
 * Known limits:
 *  - One endorsed refutation is heavy evidence, not a decisive blow (`weight`).
 *  - Votes are assumed independent. In a small group they are not, so the true
 *    intervals are wider than reported.
 *  - Parameters were set by hand and tested on one scenario.
 *
 * Pure: no Firebase, no AI. Separate from Chat's `corroboration.ts`.
 */
import { betaCdf, betaQuantile, type BetaPosterior } from './betaDistribution';

export const BETA_EVIDENCE_VERSION = 'beta-evidence-v2';

export interface BetaEvidenceConfig {
  /** Prior; with beta0 = 2 it equals the k = 4 shrinkage of `corroboration.ts`. */
  alpha0: number;
  beta0: number;
  /** W: how many votes a fully established, fully decisive argument is worth. */
  weight: number;
  /** Nothing is ever fully refuted. */
  forceMax: number;
  /** Passing a test raises less than failing one lowers. */
  severityMax: number;
}

export const DEFAULT_BETA_EVIDENCE_CONFIG: BetaEvidenceConfig = {
  alpha0: 2,
  beta0: 2,
  weight: 4,
  forceMax: 0.9,
  severityMax: 0.5,
};

export interface BetaArgument {
  kind: 'critique' | 'strengthen';
  /** People who judged the argument valid. */
  endorsements: number;
  /** People who judged it invalid. */
  rejections: number;
  /** Critiques: how damaging it is to its parent if valid. */
  force?: number;
  /** How severe a test of the parent the argument is. */
  severity?: number;
  /** Examined although its votes cancel out. */
  isExamined?: boolean;
  children: BetaArgument[];
}

/** A wording takes no votes: its posterior comes only from its arguments. */
export interface BetaWording {
  kind: 'wording';
  children: BetaArgument[];
}

export type BetaEvidenceNode = BetaArgument | BetaWording;

export interface WordingScore {
  alpha: number;
  beta: number;
  /** C, the posterior mean. */
  mean: number;
  ciLow: number;
  ciHigh: number;
  evidenceMass: number;
  pendingCount: number;
  evaluation: number;
  combined: number;
  modelVersion: string;
}

const EVEN_ODDS = 0.5;
const CREDIBLE_TAIL = 0.1; // 80% interval

function clampTo(max: number, value = 0): number {
  return value > 0 ? Math.min(max, value) : 0; // NaN and negatives carry no influence
}

export function posterior(
  node: BetaEvidenceNode,
  cfg: BetaEvidenceConfig = DEFAULT_BETA_EVIDENCE_CONFIG,
): BetaPosterior {
  let alpha = cfg.alpha0;
  let beta = cfg.beta0;

  if (node.kind !== 'wording') {
    alpha += clampTo(Infinity, node.endorsements);
    beta += clampTo(Infinity, node.rejections);
  }

  for (const child of node.children) {
    const influence = 2 * stands(child, cfg) - 1; // 0 = no influence
    const support = cfg.weight * clampTo(cfg.severityMax, child.severity);

    if (child.kind === 'strengthen') {
      alpha += support * Math.max(0, influence);
    } else if (influence > 0) {
      beta += cfg.weight * clampTo(cfg.forceMax, child.force) * influence;
    } else {
      alpha += support * -influence;
    }
  }

  return { alpha, beta };
}

/** P(theta > 0.5): the probability that the node is valid. */
export function stands(
  node: BetaEvidenceNode,
  cfg: BetaEvidenceConfig = DEFAULT_BETA_EVIDENCE_CONFIG,
): number {
  const { alpha, beta } = posterior(node, cfg);

  // Exactly even, not 0.5 plus rounding: an unexamined argument must move nothing.
  return alpha === beta ? EVEN_ODDS : 1 - betaCdf(EVEN_ODDS, alpha, beta);
}

export function betaCorroboration(
  wording: BetaWording,
  cfg: BetaEvidenceConfig = DEFAULT_BETA_EVIDENCE_CONFIG,
): number {
  const { alpha, beta } = posterior(wording, cfg);

  return alpha / (alpha + beta);
}

function wasVotedOn(argument: BetaArgument): boolean {
  return argument.isExamined === true || argument.endorsements + argument.rejections > 0;
}

function isExamined(argument: BetaArgument): boolean {
  return wasVotedOn(argument) || argument.children.some(isExamined);
}

/** Arguments below `node` with no votes on them or on anything beneath them. */
export function countPending(node: BetaEvidenceNode): number {
  return node.children.reduce(
    (count, child) => count + (isExamined(child) ? 0 : 1) + countPending(child),
    0,
  );
}

/** E: the mean evaluation, shrunk toward 0 by one neutral vote. */
export function shrunkEvaluation(evaluations: readonly number[]): number {
  const sum = evaluations.reduce((total, value) => total + value, 0);

  return sum / (evaluations.length + 1);
}

/** RS: corroboration discounts support; it never softens opposition. */
export function combinedScore(evaluation: number, corroboration: number): number {
  return evaluation > 0 ? evaluation * corroboration : evaluation;
}

export function scoreWording(
  wording: BetaWording,
  evaluations: readonly number[],
  cfg: BetaEvidenceConfig = DEFAULT_BETA_EVIDENCE_CONFIG,
): WordingScore {
  const { alpha, beta } = posterior(wording, cfg);
  const mean = alpha / (alpha + beta);
  const evaluation = shrunkEvaluation(evaluations);

  return {
    alpha,
    beta,
    mean,
    ciLow: betaQuantile(CREDIBLE_TAIL, alpha, beta),
    ciHigh: betaQuantile(1 - CREDIBLE_TAIL, alpha, beta),
    evidenceMass: alpha + beta - cfg.alpha0 - cfg.beta0,
    pendingCount: countPending(wording),
    evaluation,
    combined: combinedScore(evaluation, mean),
    modelVersion: BETA_EVIDENCE_VERSION,
  };
}
