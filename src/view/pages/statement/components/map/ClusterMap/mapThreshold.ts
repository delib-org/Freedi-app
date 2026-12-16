import type { MapFilterMetric } from '@freedi/shared-types';

const PERCENT_SCALE = 100;
const AVERAGE_DECIMALS = 2;

/**
 * The map filter's threshold as a host reads it. Agreement is stored as a
 * fraction (-1…1) and shown as a whole number with no "%" (an agreement score
 * is not a share of people; IA spec main-question-clarity §3.3). An average
 * rating keeps two decimals.
 */
export function formatMapThreshold(metric: MapFilterMetric, value: number): string {
	if (metric === 'consensus') return String(Math.round(value * PERCENT_SCALE));

	return value.toFixed(AVERAGE_DECIMALS);
}
