/**
 * Number formatters. `nis`, `pct` and `big` reproduce the prototype's
 * functions exactly. Thousands separators are written by hand (he-IL uses a
 * comma) so the output never depends on the runtime's locale data.
 */

const NIS_STEP = 5;
const BILLION = 1e9;
const MILLION = 1e6;
const CURRENCY = '₪';
const MINUS_WORD = 'מינוס ';

function groupThousands(digits: string): string {
	return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function roundToStep(x: number): number {
	return Math.round(x / NIS_STEP) * NIS_STEP;
}

/** Rounded to the nearest 5, no currency sign: "705", "1,005", "מינוס 110". */
export function nisNumber(x: number): string {
	const rounded = roundToStep(x);

	return (rounded < 0 ? MINUS_WORD : '') + groupThousands(String(Math.abs(rounded)));
}

/** Shekels rounded to the nearest 5: "335 ₪", "מינוס 110 ₪". */
export function nis(x: number): string {
	return `${nisNumber(x)} ${CURRENCY}`;
}

/** A fraction as a percentage with one decimal at most: 0.06 -> "6%". */
export function pct(x: number): string {
	return Math.round(x * 1000) / 10 + '%';
}

/** Large sums: billions with one decimal, otherwise whole millions. */
export function big(x: number): string {
	return x >= BILLION
		? Math.round(x / 1e8) / 10 + ` מיליארד ${CURRENCY}`
		: Math.round(x / MILLION) + ` מיליון ${CURRENCY}`;
}

/** A plain number, three decimals at most, with thousands separators. */
export function num(x: number): string {
	const rounded = Math.round(x * 1000) / 1000;
	const [whole, fraction] = String(Math.abs(rounded)).split('.');
	const sign = rounded < 0 ? '-' : '';

	return sign + groupThousands(whole) + (fraction ? `.${fraction}` : '');
}

export type Formatter = (x: number) => string;

export const FORMATTERS: Readonly<Record<string, Formatter>> = { nis, pct, big, num };
