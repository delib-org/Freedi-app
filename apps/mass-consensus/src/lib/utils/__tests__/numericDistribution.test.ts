import { computeNumericDistribution, formatBinLabel } from '../numericDistribution';

describe('numericDistribution', () => {
  describe('computeNumericDistribution', () => {
    it('returns undefined when there are no finite values', () => {
      expect(computeNumericDistribution([])).toBeUndefined();
      expect(computeNumericDistribution([NaN, Infinity])).toBeUndefined();
    });

    it('bins ages into round decades', () => {
      const d = computeNumericDistribution([14, 25, 41, 45, 49, 52, 85]);

      expect(d?.bins.map((b) => [b.from, b.to, b.count])).toEqual([
        [10, 20, 1],
        [20, 30, 1],
        [30, 40, 0],
        [40, 50, 3],
        [50, 60, 1],
        [60, 70, 0],
        [70, 80, 0],
        [80, 90, 1],
      ]);
      expect(d?.integer).toBe(true);
    });

    it('keeps whole-number labels when one age has a decimal', () => {
      const d = computeNumericDistribution([14.5, 25, 41, 45, 52, 85]);

      expect(d?.integer).toBe(true);
      expect(d?.bins.map((b) => formatBinLabel(b, d.integer))[0]).toBe('10–19');
    });

    it('uses decimal labels on a fine scale with decimals', () => {
      const d = computeNumericDistribution([1, 1.5, 2.5, 4]);

      expect(d?.integer).toBe(false);
    });

    it('counts every value exactly once', () => {
      const values = [1, 3, 3, 7, 10, 10, 10, 22, 99];
      const d = computeNumericDistribution(values);
      const total = d?.bins.reduce((sum, b) => sum + b.count, 0);

      expect(total).toBe(values.length);
    });

    it('keeps at most the requested number of bins', () => {
      const values = Array.from({ length: 500 }, (_, i) => i * 3.7);

      expect(computeNumericDistribution(values, 10)?.bins.length).toBeLessThanOrEqual(11);
    });

    it('gives whole numbers on a small scale one bin each', () => {
      const d = computeNumericDistribution([1, 2, 2, 3, 5]);

      expect(d?.bins.map((b) => b.count)).toEqual([1, 2, 1, 0, 1]);
      expect(d?.bins.map((b) => formatBinLabel(b, true))).toEqual(['1', '2', '3', '4', '5']);
    });

    it('handles a single repeated value', () => {
      const d = computeNumericDistribution([7, 7, 7]);

      expect(d?.bins).toEqual([{ from: 7, to: 8, count: 3 }]);
      expect(d?.median).toBe(7);
    });

    it('computes min, max, rounded average and median', () => {
      const d = computeNumericDistribution([4, 1, 3, 2]);

      expect(d).toMatchObject({ min: 1, max: 4, average: 2.5, median: 2.5 });
      expect(computeNumericDistribution([1, 2, 10])?.average).toBe(4.33);
      expect(computeNumericDistribution([1, 2, 10])?.median).toBe(2);
    });

    it('bins decimals without float noise on the edges', () => {
      const d = computeNumericDistribution([0.1, 0.25, 0.3, 0.9]);

      expect(d?.integer).toBe(false);
      d?.bins.forEach((b) => {
        expect(String(b.from)).not.toMatch(/0000000/);
        expect(String(b.to)).not.toMatch(/0000000/);
      });
      expect(d?.bins.reduce((sum, b) => sum + b.count, 0)).toBe(4);
    });

    it('handles negative values', () => {
      const d = computeNumericDistribution([-15, -3, 0, 4]);

      expect(d?.bins[0].from).toBeLessThanOrEqual(-15);
      expect(d?.bins.reduce((sum, b) => sum + b.count, 0)).toBe(4);
    });
  });

  describe('formatBinLabel', () => {
    it('shows an inclusive range for whole numbers', () => {
      expect(formatBinLabel({ from: 40, to: 50, count: 0 }, true)).toBe('40–49');
    });

    it('shows the edges for decimals', () => {
      expect(formatBinLabel({ from: 0.5, to: 1, count: 0 }, false)).toBe('0.5–1');
    });
  });
});
