/** How many columns a numeric answer's histogram may have at most. */
export const MAX_DISTRIBUTION_BINS = 10;

/** Bin widths are 1, 2 or 5 times a power of ten, so the edges are round. */
const NICE_STEPS = [1, 2, 5];
const DECIMAL_BASE = 10;
const AVERAGE_PRECISION = 100;
/** Narrowest bin that still reads as a whole-number range when values have decimals. */
const MIN_WHOLE_RANGE_WIDTH = 2;

export interface NumericBin {
  /** Lowest value the bin holds. */
  from: number;
  /** First value of the next bin: the bin holds from <= value < to. */
  to: number;
  count: number;
}

export interface NumericDistribution {
  min: number;
  max: number;
  average: number;
  median: number;
  /**
   * True when bins are labelled as whole-number ranges ("40–49"): every value
   * is whole, or each bin spans at least two whole numbers, so a stray 14.5
   * among ages does not turn every label into "40–50".
   */
  integer: boolean;
  bins: NumericBin[];
}

function niceBinWidth(span: number, maxBins: number, integer: boolean): number {
  const raw = span / maxBins;
  if (raw <= 0) return 1;

  const power = Math.pow(DECIMAL_BASE, Math.floor(Math.log10(raw)));
  for (const step of NICE_STEPS) {
    const width = step * power;
    if (width >= raw && (!integer || width >= 1)) return width;
  }
  const width = DECIMAL_BASE * power;

  return integer ? Math.max(1, width) : width;
}

function median(sorted: number[]): number {
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Rounds away float noise such as 0.30000000000000004 on bin edges. */
function clean(value: number): number {
  return Number(value.toPrecision(12));
}

/**
 * Min, max, average, median and round-edged histogram bins of numeric answers.
 * Returns undefined when there is nothing to describe.
 */
export function computeNumericDistribution(
  values: number[],
  maxBins: number = MAX_DISTRIBUTION_BINS
): NumericDistribution | undefined {
  const finite = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (finite.length === 0) return undefined;

  const min = finite[0];
  const max = finite[finite.length - 1];
  const allWhole = finite.every((v) => Number.isInteger(v));
  const width = niceBinWidth(max - min, maxBins, allWhole);
  const integer = allWhole || (Number.isInteger(width) && width >= MIN_WHOLE_RANGE_WIDTH);
  const start = clean(Math.floor(min / width) * width);
  const binCount = Math.floor(clean((max - start) / width)) + 1;

  const bins: NumericBin[] = Array.from({ length: binCount }, (_, i) => ({
    from: clean(start + i * width),
    to: clean(start + (i + 1) * width),
    count: 0,
  }));
  for (const value of finite) {
    const index = Math.min(binCount - 1, Math.floor(clean((value - start) / width)));
    bins[index].count++;
  }

  const sum = finite.reduce((total, v) => total + v, 0);

  return {
    min,
    max,
    average: Math.round((sum / finite.length) * AVERAGE_PRECISION) / AVERAGE_PRECISION,
    median: median(finite),
    integer,
    bins,
  };
}

/** "40–49" for whole numbers, "7" for a one-number bin, "0.5–1" otherwise. */
export function formatBinLabel(bin: NumericBin, integer: boolean): string {
  if (integer) {
    const last = bin.to - 1;

    return last === bin.from ? String(bin.from) : `${bin.from}–${last}`;
  }

  return `${bin.from}–${bin.to}`;
}
