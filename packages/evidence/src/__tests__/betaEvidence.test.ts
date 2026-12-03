import { describe, it, expect } from 'vitest';
import {
  BETA_EVIDENCE_VERSION,
  DEFAULT_BETA_EVIDENCE_CONFIG,
  betaCorroboration,
  combinedScore,
  countPending,
  posterior,
  probabilityGreater,
  scoreWording,
  shrunkEvaluation,
  stands,
  type BetaArgument,
  type BetaWording,
} from '../index';

const TOLERANCE = 0.01;

function critique(
  votes: [number, number],
  force: number,
  severity: number,
  ...children: BetaArgument[]
): BetaArgument {
  return { kind: 'critique', endorsements: votes[0], rejections: votes[1], force, severity, children };
}

function strengthen(
  votes: [number, number],
  severity: number,
  ...children: BetaArgument[]
): BetaArgument {
  return { kind: 'strengthen', endorsements: votes[0], rejections: votes[1], severity, children };
}

function wording(...children: BetaArgument[]): BetaWording {
  return { kind: 'wording', children };
}

function expectNear(actual: number, expected: number): void {
  // Contract values are printed to 2 decimals, tolerance 0.01.
  expect(Math.abs(actual - expected), `${actual} vs ${expected}`).toBeLessThanOrEqual(TOLERANCE);
}

const C = (...children: BetaArgument[]): number => betaCorroboration(wording(...children));

describe('acceptance vectors: single arguments', () => {
  it.each([
    [0, 0.5], [1, 0.69], [2, 0.81], [3, 0.89], [4, 0.94], [5, 0.96],
  ])('stands with %i endorsements', (n, expected) => {
    expectNear(stands(strengthen([n, 0], 0.1)), expected);
  });

  it('two against two stands at 0.5', () => {
    expect(stands(critique([2, 2], 0.8, 0.4))).toBe(0.5);
  });

  it.each([
    [0, 0.5], [1, 0.38], [2, 0.33], [3, 0.31], [4, 0.29],
  ])('critique endorsed by %i', (n, expected) => {
    expectNear(C(critique([n, 0], 0.8, 0.4)), expected);
  });

  it.each([
    [1, 0.57], [2, 0.6], [3, 0.62], [4, 0.63],
  ])('critique rejected by %i', (n, expected) => {
    expectNear(C(critique([0, n], 0.8, 0.4)), expected);
  });

  it('five strengthenings', () => {
    expectNear(C(...Array.from({ length: 5 }, () => strengthen([2, 0], 0.15))), 0.66);
  });

  it.each([
    [0, 0.31], [1, 0.35], [2, 0.39], [3, 0.42], [4, 0.45], [5, 0.46],
  ])('counter-critique endorsed by %i', (n, expected) => {
    expectNear(C(critique([3, 0], 0.8, 0.4, critique([n, 0], 0.7, 0.3))), expected);
  });
});

describe('acceptance vectors: ten-step scenario', () => {
  const k2 = (...children: BetaArgument[]): BetaArgument => critique([0, 0], 0.7, 0.3, ...children);
  const k1 = (...children: BetaArgument[]): BetaArgument =>
    critique([3, 0], 0.8, 0.4, strengthen([0, 0], 0.15), ...children);
  const k3 = (force = 0.8, severity = 0.4): BetaArgument => critique([2, 0], force, severity);
  const k4 = (...children: BetaArgument[]): BetaArgument => critique([0, 0], 0.5, 0.3, ...children);
  const k5 = critique([3, 0], 0.8, 0.4);
  const s2 = strengthen([2, 0], 0.25);

  it('follows C(A) and C(B) step by step', () => {
    expectNear(C(), 0.5); // 1
    expectNear(C(critique([0, 0], 0.8, 0.4)), 0.5); // 2
    expectNear(C(k1()), 0.31); // 3
    expectNear(C(k1(k2())), 0.31); // 4
    expectNear(C(k1(k2(k3()))), 0.3); // 5
    expectNear(C(), 0.5); // 6, B
    expectNear(C(k4()), 0.5); // 7
    expectNear(C(k4(k5)), 0.59); // 8
    expectNear(C(k4(k5), s2), 0.64); // 9
  });

  it('ends with the agreed scores', () => {
    const a = scoreWording(wording(k1(k2(k3()))), [-1, -1, 1, -1, -1]);
    const b = scoreWording(wording(k4(k5), s2), [1, 1, 1, 1, 1]);
    const expected: [number, number][] = [
      [a.mean, 0.3], [a.ciLow, 0.1], [a.ciHigh, 0.53], [a.evaluation, -0.5], [a.combined, -0.5],
      [b.mean, 0.64], [b.ciLow, 0.37], [b.ciHigh, 0.87], [b.evaluation, 0.83], [b.combined, 0.53],
      [probabilityGreater(b, a), 0.9],
    ];
    expected.forEach(([actual, value]) => expectNear(actual, value));
    expect(a.pendingCount).toBe(1); // s1
    expect(b.pendingCount).toBe(0);
    expect(a.modelVersion).toBe(BETA_EVIDENCE_VERSION);
  });

  it('barely depends on the force of a deep argument', () => {
    const change = C(k1(k2(k3(0.9, 0.5)))) - C(k1(k2(k3(0.4, 0.2))));
    expect(Math.abs(change)).toBeLessThan(0.01);
  });
});

describe('properties', () => {
  it('1. an unexamined argument stands at exactly 0.5 and moves nothing', () => {
    expect(stands(critique([0, 0], 0.9, 0.5))).toBe(0.5);
    const base = posterior(wording(critique([3, 0], 0.8, 0.4)));
    const added = posterior(
      wording(critique([3, 0], 0.8, 0.4, strengthen([0, 0], 0.5)), critique([0, 0], 0.9, 0.5)),
    );
    expect(added).toEqual(base);
  });

  it('2. an evenly judged argument has no influence', () => {
    expect(C(critique([7, 7], 0.9, 0.5), strengthen([3, 3], 0.5))).toBe(0.5);
  });

  it('3. surviving a critique raises a wording', () => {
    expect(C(critique([0, 2], 0.8, 0.4))).toBeGreaterThan(0.5);
    expect(C(critique([0, 0], 0.8, 0.4, critique([3, 0], 0.8, 0.4)))).toBeGreaterThan(0.5);
  });

  it('3b. failing a test lowers more than passing it raises', () => {
    const lowered = 0.5 - C(critique([3, 0], 0.9, 0.5));
    const raised = C(critique([0, 3], 0.9, 0.5)) - 0.5;
    expect(lowered).toBeGreaterThan(raised);
  });

  it('4. refuting a defence lowers the wording', () => {
    const defence = (...c: BetaArgument[]): BetaArgument => critique([2, 0], 0.7, 0.3, ...c);
    const defended = C(critique([3, 0], 0.8, 0.4, defence()));
    const refuted = C(critique([3, 0], 0.8, 0.4, defence(critique([3, 0], 0.8, 0.4))));
    expect(refuted).toBeLessThan(defended);
  });

  it('5. evaluations never change C', () => {
    const tree = wording(critique([2, 1], 0.8, 0.4), strengthen([2, 0], 0.3));
    const wanted = scoreWording(tree, [1, 1, 1]);
    const unwanted = scoreWording(tree, [-1, -1]);
    expect(unwanted.alpha).toBe(wanted.alpha);
    expect(unwanted.beta).toBe(wanted.beta);
  });

  it('6. influence grows gradually, with diminishing steps', () => {
    const path = [0, 1, 2, 3, 4, 5, 6].map((n) => C(critique([n, 0], 0.9, 0.5)));
    const steps = path.slice(1).map((value, i) => path[i] - value);
    steps.forEach((step, i) => {
      expect(step).toBeGreaterThan(0);
      expect(step).toBeLessThan(0.15);
      if (i > 0) expect(step).toBeLessThan(steps[i - 1]);
    });
  });

  it('6b. one strongest vote does not reach the 0.9 closure bar', () => {
    const untested = posterior(wording());
    const criticised = posterior(wording(critique([1, 0], 0.9, 0.5)));
    expect(probabilityGreater(untested, criticised)).toBeLessThan(0.9);
  });

  it('a failed strengthening never lowers its parent', () => {
    expect(C(strengthen([0, 5], 0.5))).toBe(0.5);
  });
});

describe('scores and edge cases', () => {
  it('shrinks evaluations and never softens opposition', () => {
    expect(shrunkEvaluation([])).toBe(0);
    expect(shrunkEvaluation([1, 1, 1])).toBeCloseTo(0.75);
    expect(combinedScore(0.8, 0.5)).toBeCloseTo(0.4);
    expect(combinedScore(-0.5, 0.1)).toBe(-0.5);
    expect(combinedScore(0, 0.9)).toBe(0);
  });

  it('counts as pending only what nobody examined, at any depth', () => {
    const deepVote = critique([0, 0], 0.5, 0.2, strengthen([0, 0], 0.2, critique([1, 0], 0.5, 0.2)));
    expect(countPending(wording(deepVote))).toBe(0);
    expect(countPending(wording(critique([1, 0], 0.5, 0.2, strengthen([0, 0], 0.2))))).toBe(1);
    expect(countPending(wording(critique([0, 0], 0.5, 0.2, strengthen([0, 0], 0.2))))).toBe(2);
  });

  it('caps force and severity, and ignores missing or broken values', () => {
    const cfg = DEFAULT_BETA_EVIDENCE_CONFIG;
    expect(C(critique([3, 0], 5, 5))).toBe(C(critique([3, 0], cfg.forceMax, cfg.severityMax)));
    expect(C(critique([3, 0], NaN, -1))).toBe(0.5);
    const bare: BetaArgument = { kind: 'critique', endorsements: 3, rejections: 0, children: [] };
    expect(C(bare)).toBe(0.5);
  });

  it('reports no evidence mass for an untested wording', () => {
    expect(scoreWording(wording(), []).evidenceMass).toBe(0);
  });

  it('honours a custom weight', () => {
    const tree = wording(critique([3, 0], 0.8, 0.4));
    const heavy = { ...DEFAULT_BETA_EVIDENCE_CONFIG, weight: 8 };
    expect(betaCorroboration(tree, heavy)).toBeLessThan(betaCorroboration(tree));
  });
});
