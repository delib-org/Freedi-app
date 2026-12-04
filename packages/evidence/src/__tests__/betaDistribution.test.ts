import { describe, it, expect } from 'vitest';
import { betaCdf, betaQuantile, probabilityGreater } from '../betaDistribution';

describe('betaCdf', () => {
  it('matches closed forms', () => {
    expect(betaCdf(0.3, 1, 1)).toBeCloseTo(0.3, 12);
    expect(betaCdf(0.3, 2, 1)).toBeCloseTo(0.09, 12);
    expect(betaCdf(0.3, 1, 3)).toBeCloseTo(1 - 0.7 ** 3, 12);
    expect(betaCdf(0.3, 2, 2)).toBeCloseTo(3 * 0.09 - 2 * 0.027, 12);
    expect(betaCdf(0.25, 0.5, 0.5)).toBeCloseTo(1 / 3, 10); // arcsine law
  });

  it('is symmetric, bounded and stable for large parameters', () => {
    expect(betaCdf(0.2, 3.7, 1.4)).toBeCloseTo(1 - betaCdf(0.8, 1.4, 3.7), 12);
    expect(betaCdf(-1, 2, 3)).toBe(0);
    expect(betaCdf(2, 2, 3)).toBe(1);
    expect(betaCdf(0.5, 2000, 2000)).toBeCloseTo(0.5, 8);
  });
});

describe('betaQuantile', () => {
  it('inverts the CDF', () => {
    for (const p of [0.01, 0.1, 0.5, 0.9, 0.99]) {
      expect(betaCdf(betaQuantile(p, 2.3, 5.1), 2.3, 5.1)).toBeCloseTo(p, 10);
    }
    expect(betaQuantile(0, 2, 2)).toBe(0);
    expect(betaQuantile(1, 2, 2)).toBe(1);
  });
});

describe('probabilityGreater', () => {
  it('is even for equal posteriors and complementary when swapped', () => {
    const x = { alpha: 3.2, beta: 2.1 };
    const y = { alpha: 2, beta: 4 };
    expect(probabilityGreater(y, y)).toBeCloseTo(0.5, 6);
    expect(probabilityGreater(x, y) + probabilityGreater(y, x)).toBeCloseTo(1, 5);
  });
});
