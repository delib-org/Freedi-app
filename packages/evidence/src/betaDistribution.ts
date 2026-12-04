/**
 * Beta distribution maths: CDF (regularized incomplete beta, by continued
 * fraction), quantile, and P(X > Y) for two independent Betas. Pure.
 */

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
  1.5056327351493116e-7,
];
const LANCZOS_G = 7;
const HALF_LOG_TWO_PI = 0.5 * Math.log(2 * Math.PI);

const MAX_ITERATIONS = 500;
const CONVERGENCE = 1e-14;
/** Keeps Lentz's method away from dividing by zero. */
const TINY = 1e-300;
/** Halving [0,1] this many times passes double precision. */
const BISECTION_STEPS = 60;
const INTEGRATION_STEPS = 2000;

/** Natural log of the gamma function, for z > 0. */
function logGamma(z: number): number {
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const x = z - 1;
  const t = x + LANCZOS_G + 0.5;
  let sum = LANCZOS[0];
  for (let i = 1; i < LANCZOS.length; i++) sum += LANCZOS[i] / (x + i);

  return HALF_LOG_TWO_PI + (x + 0.5) * Math.log(t) - t + Math.log(sum);
}

function awayFromZero(value: number): number {
  return Math.abs(value) < TINY ? TINY : value;
}

/** Continued fraction of the incomplete beta function (modified Lentz). */
function betaContinuedFraction(x: number, a: number, b: number): number {
  let c = 1;
  let d = 1 / awayFromZero(1 - ((a + b) * x) / (a + 1));
  let result = d;

  for (let m = 1; m <= MAX_ITERATIONS; m++) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / awayFromZero(1 + even * d);
    c = awayFromZero(1 + even / c);
    result *= d * c;

    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / awayFromZero(1 + odd * d);
    c = awayFromZero(1 + odd / c);
    const step = d * c;
    result *= step;
    if (Math.abs(step - 1) < CONVERGENCE) break;
  }

  return result;
}

/** P(X <= x) for X ~ Beta(a, b). */
export function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );

  // The fraction converges fast only on this side of the mean.
  return x < (a + 1) / (a + b + 2)
    ? (front * betaContinuedFraction(x, a, b)) / a
    : 1 - (front * betaContinuedFraction(1 - x, b, a)) / b;
}

/** The x for which P(X <= x) = p, X ~ Beta(a, b). */
export function betaQuantile(p: number, a: number, b: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < BISECTION_STEPS; i++) {
    const middle = (low + high) / 2;
    if (betaCdf(middle, a, b) < p) low = middle;
    else high = middle;
  }

  return (low + high) / 2;
}

export interface BetaPosterior {
  alpha: number;
  beta: number;
}

/** P(X > Y) for independent X and Y. Midpoint rule over X's own mass. */
export function probabilityGreater(x: BetaPosterior, y: BetaPosterior): number {
  let total = 0;
  let previous = 0;
  for (let i = 1; i <= INTEGRATION_STEPS; i++) {
    const cumulative = betaCdf(i / INTEGRATION_STEPS, x.alpha, x.beta);
    const middle = (i - 0.5) / INTEGRATION_STEPS;
    total += (cumulative - previous) * betaCdf(middle, y.alpha, y.beta);
    previous = cumulative;
  }

  return total;
}
