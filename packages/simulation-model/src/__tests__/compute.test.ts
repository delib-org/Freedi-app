import { describe, expect, it } from 'vitest';
import { computeCard, getCard, getPack, isComputableCard, nis, pct, big } from '../index';
import type { CardComputation, ComputableCard, ModelPack } from '../index';
import { EXPECTED } from './expectedCards';

const PACK_ID = 'cost-of-living';
const RELATIVE_TOLERANCE = 1e-12;

function loadPack(): ModelPack {
	const pack = getPack(PACK_ID);
	if (!pack) throw new Error('pack missing');

	return pack;
}

function loadCard(id: string): ComputableCard {
	const card = getCard(PACK_ID, id);
	if (!card || !isComputableCard(card)) throw new Error(`card ${id} missing`);

	return card;
}

function compute(id: string, pack: ModelPack = loadPack()): CardComputation {
	const result = computeCard(pack, loadCard(id));
	if (!result) throw new Error(`card ${id} gave no result`);

	return result;
}

function expectClose(actual: number, expected: number, label: string): void {
	const tolerance = Math.max(Math.abs(expected) * RELATIVE_TOLERANCE, 1e-12);
	expect(Math.abs(actual - expected), `${label}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tolerance);
}

describe.each(Object.keys(EXPECTED))('computeCard: %s', (id) => {
	const expected = EXPECTED[id];
	const result = compute(id);

	it('reproduces every output of the prototype calc at default values', () => {
		expect(Object.keys(result.outputs).sort()).toEqual(Object.keys(expected.outputs).sort());
		Object.entries(expected.outputs).forEach(([name, value]) => expectClose(result.outputs[name], value, name));
	});

	it('gives the personal saving at default, low and high', () => {
		expectClose(result.personal.value, expected.outputs.S, 'value');
		expectClose(result.personal.low, expected.low, 'low');
		expectClose(result.personal.high, expected.high, 'high');
		expectClose(result.outputsLow.S, expected.low, 'outputsLow.S');
		expectClose(result.outputsHigh.S, expected.high, 'outputsHigh.S');
	});

	it('prints the range as the prototype does', () => {
		expect(result.rangeText).toBe(expected.rangeText);
		expect(result.rangeShort).toBe(expected.rangeShort);
	});

	it('writes the collective sentences and the who-pays rows', () => {
		expect(result.collectiveTitle).toBe(expected.collectiveTitle);
		expect(result.collectiveSentences).toEqual(expected.collective);
		expect(result.whoPays.map((row) => [row.who, row.text])).toEqual(expected.whoPays);
	});

	it('writes the two one-line sentences and the main assumption', () => {
		expect(result.linePersonal).toBe(expected.linePersonal);
		expect(result.lineCollective).toBe(expected.lineCollective);
		expect(result.mainAssumption).toBe(expected.mainAssumption);
	});

	it('records the pack id and model version', () => {
		expect(result).toMatchObject({ packId: PACK_ID, packVersion: '0.1', cardId: id });
	});

	it('is deterministic', () => {
		expect(compute(id)).toEqual(result);
	});
});

describe('computeCard: anchors for the private card', () => {
	const result = compute('private');

	it('matches the agreed numbers', () => {
		expect(nis(result.personal.value)).toBe('335 ₪');
		expect(result.personal.low).toBeCloseTo(100.38, 10);
		expect(result.personal.high).toBeCloseTo(702.66, 10);
		expect(pct(result.outputs.m)).toBe('6%');
		expect(nis(result.outputs.C)).toBe('455 ₪');
		expect(nis(result.outputs.other)).toBe('200 ₪');
		expect(result.outputs.brands).toBeCloseTo(2.0076e9, 0);
		expect(big(result.outputs.brands)).toBe('2 מיליארד ₪');
	});
});

describe('computeCard: when branches', () => {
	it('uses the second set of sentences when too few families adopt (m = 0)', () => {
		const pack = loadPack();
		const result = compute('private', { ...pack, constants: { ...pack.constants, a: 0.2 } });
		expect(result.outputs.m).toBe(0);
		expectClose(result.outputs.C, 334.6, 'C');
		expect(result.outputs.brands).toBeCloseTo(803040000, 3);
		expect(result.collectiveSentences).toEqual([
			'מעט מדי צרכנים עברו, והרשתות לא משנות מחירים',
			'כל משפחה שעברה חוסכת 335 ₪ בחודש, ולא יותר',
		]);
	});

	it('uses the first set exactly above the threshold', () => {
		const pack = loadPack();
		const result = compute('private', { ...pack, constants: { ...pack.constants, a: 0.4 } });
		expect(result.collectiveSentences).toHaveLength(3);
		expect(result.collectiveSentences[0]).toBe('מחירי המותגים יורדים בכ־3%, כי היצרנים מאבדים לקוחות');
	});
});

describe('computeCard: range rules', () => {
	const pack = loadPack();
	const withParameters = (id: string, change: (card: ComputableCard) => void): CardComputation => {
		const card: ComputableCard = JSON.parse(JSON.stringify(loadCard(id)));
		change(card);
		const result = computeCard(pack, card);
		if (!result) throw new Error('no result');

		return result;
	};

	it('never shows a negative low end', () => {
		const result = compute('pt');
		expect(result.personal.low).toBe(-1);
		expect(result.rangeText.startsWith('0 ₪')).toBe(true);
	});

	it('prints one value when low and high round the same', () => {
		const result = withParameters('private', (card) => {
			card.parameters.s = { ...card.parameters.s, low: 0.4, high: 0.4 };
			card.parameters.d = { ...card.parameters.d, low: 0.25, high: 0.25 };
		});
		expect(result.rangeText).toBe('335 ₪');
		expect(result.rangeShort).toBe('335 ₪');
		expect(result.linePersonal).toBe('חוסך כ־335 ₪ בחודש למשפחה.');
	});

	it('prints "0 ₪ היום" for a late card whatever the numbers are', () => {
		const result = withParameters('private', (card) => {
			card.flags = { ...card.flags, late: true };
		});
		expect(result.rangeText).toBe('0 ₪ היום');
	});

	it('uses the law title only for law cards', () => {
		expect(compute('online').collectiveTitle).toBe('אם רבים יעשו זאת');
		expect(compute('wage').collectiveTitle).toBe('אם המדינה תעשה זאת');
	});
});

describe('computeCard: name scoping', () => {
	it('keeps the parameter C of the pt card reachable after the output C is set', () => {
		const result = compute('pt');
		expectClose(result.outputs.real, 60 * (7.85 - 4.43) - 315, 'real');
		expectClose(result.outputs.C, 156 - 289854900 / 3000000, 'C');
	});
});

describe('computeCard: cards without formulas', () => {
	it('returns null for the jobs card', () => {
		const pack = loadPack();
		const jobs = getCard(PACK_ID, 'jobs');
		if (!jobs) throw new Error('jobs missing');
		expect(computeCard(pack, jobs)).toBeNull();
	});

	it('throws when the personal output is not among the outputs', () => {
		const card: ComputableCard = { ...loadCard('private'), personalOutput: 'missing' };
		expect(() => computeCard(loadPack(), card)).toThrow(/no output named "missing"/);
	});
});
