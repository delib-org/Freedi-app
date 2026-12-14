import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { collectStrings, getCard, getPack, isComputableCard, listPacks, validatePack } from '../index';
import type { ModelPack } from '../index';

const PACK_ID = 'cost-of-living';
const CARD_IDS = ['private', 'online', 'pt', 'excise', 'housing', 'cap', 'wage', 'jobs'];
const PACK_DIR = join(__dirname, '..', 'packs', PACK_ID);

function loadPack(): ModelPack {
	const pack = getPack(PACK_ID);
	if (!pack) throw new Error('pack missing');

	return pack;
}

/** A deep copy the test may break on purpose. */
function copyPack(): { cards: Record<string, unknown>[] } & Record<string, unknown> {
	return JSON.parse(JSON.stringify(loadPack()));
}

describe('registry', () => {
	it('lists the cost of living pack with its eight cards', () => {
		expect(listPacks()).toEqual([{ id: PACK_ID, name: 'יוקר המחיה', version: '0.1', cardIds: CARD_IDS }]);
	});

	it('holds the pack constants and block titles', () => {
		const pack = loadPack();
		expect(pack.constants).toEqual({ N: 3000000, CAR: 0.727, a: 0.5 });
		expect(pack.blockTitles).toEqual({
			personal: 'מה משפחה חוסכת',
			collective: 'אם רבים יעשו זאת',
			collectiveLaw: 'אם המדינה תעשה זאת',
			whoPays: 'מי משלם',
		});
	});

	it('finds a card and returns undefined for unknown ids', () => {
		expect(getCard(PACK_ID, 'private')?.name).toBe('לקנות מוצרים לא ממותגים, לפי מחיר');
		expect(getCard(PACK_ID, 'nope')).toBeUndefined();
		expect(getPack('nope')).toBeUndefined();
		expect(getCard('nope', 'private')).toBeUndefined();
	});

	it('has one card file per card id', () => {
		const files = readdirSync(join(PACK_DIR, 'cards')).sort();
		expect(files).toEqual(CARD_IDS.map((id) => `${id}.json`).sort());
	});

	it('carries flags and statuses over from the prototype', () => {
		const flagsOf = (id: string) => getCard(PACK_ID, id)?.flags;
		expect(flagsOf('private')).toEqual({ law: false, paper: false, late: false });
		expect(flagsOf('excise')).toEqual({ law: true, paper: false, late: false });
		expect(flagsOf('housing')).toEqual({ law: true, paper: false, late: true });
		expect(flagsOf('cap')).toEqual({ law: true, paper: true, late: false });
		const privateCard = getCard(PACK_ID, 'private');
		const wage = getCard(PACK_ID, 'wage');
		if (!privateCard || !isComputableCard(privateCard) || !wage || !isComputableCard(wage)) {
			throw new Error('cards missing');
		}
		expect(privateCard.parameters.E.status).toBe('sourced');
		expect(privateCard.parameters.s.status).toBe('assumption');
		expect(privateCard.parameters.d.status).toBe('partial');
		expect(wage.parameters.e0.status).toBe('disputed');
		expect(privateCard.parameters.d).toMatchObject({ value: 0.25, low: 0.15, high: 0.35, unit: 'חלק' });
	});

	it('keeps the jobs card without formulas', () => {
		const jobs = getCard(PACK_ID, 'jobs');
		if (!jobs) throw new Error('jobs missing');
		expect(isComputableCard(jobs)).toBe(false);
		expect('noModelText' in jobs && jobs.noModelText).toContain('למודל אין עדיין נוסחה');
		expect(jobs.gaps).toHaveLength(2);
		expect(jobs.tests).toEqual([]);
	});

	it('has no keyword lists', () => {
		loadPack().cards.forEach((card) => expect(card).not.toHaveProperty('kw'));
	});
});

describe('validatePack', () => {
	it('accepts the shipped pack and all its cards', () => {
		expect(validatePack(loadPack())).toEqual({ valid: true, errors: [] });
	});

	it('rejects a value that is not a pack', () => {
		expect(validatePack(null).valid).toBe(false);
		expect(validatePack({}).valid).toBe(false);
	});

	it('reports an invalid parameter status', () => {
		const pack = copyPack();
		(pack.cards[0].parameters as Record<string, { status: string }>).s.status = 'guess';
		expect(validatePack(pack).errors).toEqual(['card "private": parameter "s" has an invalid status']);
	});

	it('reports a value outside its range', () => {
		const pack = copyPack();
		(pack.cards[0].parameters as Record<string, { low: number }>).s.low = 0.9;
		expect(validatePack(pack).errors[0]).toContain('low <= value <= high');
	});

	it('reports an output that reads an unknown name or a later output', () => {
		const pack = copyPack();
		pack.cards[0].outputs = [
			{ name: 'S', expr: 'E * s * zzz' },
			{ name: 'm', expr: 'C' },
			{ name: 'C', expr: 'S' },
		];
		const { errors } = validatePack(pack);
		expect(errors).toContain('card "private": output "S" reads unknown name "zzz"');
		expect(errors).toContain('card "private": output "m" reads unknown name "C"');
	});

	it('reports a broken expression, template or condition', () => {
		const pack = copyPack();
		pack.cards[0].outputs = [{ name: 'S', expr: 'E * (s' }];
		pack.cards[0].linePersonal = 'חוסך {usd:S}';
		pack.cards[0].lineCollective = 'חוסך {nope}';
		pack.cards[0].collective = [{ text: 'x {nis:S}', when: 'q > 0' }];
		const errors = validatePack(pack).errors.join('\n');
		expect(errors).toContain('output "S"');
		expect(errors).toContain('unknown format "usd"');
		expect(errors).toContain('unknown placeholder "{nope}"');
		expect(errors).toContain('collective[0].when reads unknown name "q"');
	});

	it('reports a missing personal output, missing texts and duplicate ids', () => {
		const pack = copyPack();
		pack.cards[0].personalOutput = 'nothing';
		pack.cards[1].claim = '';
		pack.cards[2].id = 'online';
		const errors = validatePack(pack).errors.join('\n');
		expect(errors).toContain('"personalOutput" must name one of the outputs');
		expect(errors).toContain('"claim" must be a non-empty text');
		expect(errors).toContain('card ids must be unique');
	});

	it('requires noModelText on a card without formulas', () => {
		const pack = copyPack();
		delete pack.cards[7].noModelText;
		expect(validatePack(pack).errors).toEqual(['card "jobs": "noModelText" must be a non-empty text']);
	});

	it('reports an en dash or em dash in a card or in the pack', () => {
		const pack = copyPack();
		pack.cards[0].claim = 'חוסך 100 – 705';
		pack.name = 'יוקר — המחיה';
		const errors = validatePack(pack).errors.join('\n');
		expect(errors).toContain('card "private": texts must not contain');
		expect(errors).toContain('pack: texts must not contain');
	});
});

describe('Hebrew text rules', () => {
	const DASHES = /[–—]/;

	it('has no en dash or em dash in any string of the pack or its cards', () => {
		const strings = collectStrings(loadPack());
		expect(strings.length).toBeGreaterThan(200);
		expect(strings.filter((text) => DASHES.test(text))).toEqual([]);
	});

	it('has no en dash or em dash in the raw JSON files', () => {
		const files = [join(PACK_DIR, 'pack.json'), ...CARD_IDS.map((id) => join(PACK_DIR, 'cards', `${id}.json`))];
		files.forEach((file) => expect(DASHES.test(readFileSync(file, 'utf8')), file).toBe(false));
	});
});
