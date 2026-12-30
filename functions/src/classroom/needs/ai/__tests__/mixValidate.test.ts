import { validateMix, type MixItem } from '../mixValidate';

const items: MixItem[] = [
	{ itemId: 'r1', text: 'שקט', count: 3 },
	{ itemId: 'r2', text: 'להתרכז', count: 1 },
	{ itemId: 'r3', text: 'לנוח', count: 1 },
	{ itemId: 'r4', text: 'פיצה', count: 1 },
];

interface Answer {
	needs: { text: string; sources: string[] }[];
	unassigned: string[];
}

const good: Answer = {
	needs: [
		{ text: 'להתרכז בשיעור', sources: ['r1', 'r2'] },
		{ text: 'לנוח בהפסקה', sources: ['r3'] },
	],
	unassigned: ['r4'],
};
/** What the model writes: groups of sentences, and needs made of groups. */
const asModelAnswer = ({ needs, unassigned }: Answer): string =>
	JSON.stringify({
		unassigned: unassigned.map((id) => ({ id, why: 'joke' })),
		groups: needs.map(({ sources }, index) => ({ id: `g${index}`, label: '', ids: sources })),
		joins: [],
		needs: needs.map(({ text }, index) => ({ text, groups: [`g${index}`] })),
	});
const validate = (answer: Answer, target = 2): ReturnType<typeof validateMix> =>
	validateMix(asModelAnswer(answer), items, target);
const errorsOf = (answer: Answer, target = 2): string[] => {
	const result = validate(answer, target);

	return result.ok ? [] : result.errors;
};

describe('validateMix', () => {
	it('accepts a complete answer and measures it by students, not by sentences', () => {
		const result = validate(good);
		expect(result).toMatchObject({
			ok: true,
			needs: good.needs,
			unassigned: ['r4'],
			repairs: { missing: [], repeated: [], unknownCount: 0 },
			metrics: { infinitiveShare: 1, largestNeedShare: 0.8, unassignedCount: 1 },
		});
	});

	it.each([
		'not json',
		'[]',
		'{"needs":[]}',
		'{"needs":[{"text":1,"groups":[]}],"groups":[],"unassigned":[]}',
	])('refuses the shape %s without quoting it', (raw) => {
		expect(validateMix(raw, items, 2)).toEqual({
			ok: false,
			errors: ['The answer is not JSON of the requested shape.'],
		});
	});

	it('builds a need from every group that was joined into it, and ignores unknown groups', () => {
		const answer = {
			unassigned: [{ id: 'r4', why: 'joke' }],
			groups: [
				{ id: 'g1', label: 'שקט', ids: ['r1'] },
				{ id: 'g2', label: 'ריכוז', ids: ['r2'] },
				{ id: 'g3', label: 'מנוחה', ids: ['r3'] },
			],
			joins: [['g1', 'g2']],
			needs: [
				{ text: 'להתרכז', groups: ['g1', 'g2', 'g9'] },
				{ text: 'לנוח', groups: ['g3'] },
			],
		};
		expect(validateMix(JSON.stringify(answer), items, 2)).toMatchObject({
			ok: true,
			needs: [{ sources: ['r1', 'r2'] }, { sources: ['r3'] }],
		});
	});

	it('moves a forgotten sentence to unassigned', () => {
		const result = validate({ ...good, unassigned: [] });
		expect(result).toMatchObject({ ok: true, unassigned: ['r4'], repairs: { missing: ['r4'] } });
	});

	it('keeps the first place of a repeated sentence and drops unknown ids', () => {
		const result = validate({
			needs: [good.needs[0], { text: 'לנוח', sources: ['r3', 'r1', 'r99'] }],
			unassigned: ['r4', 'r3'],
		});
		expect(result).toMatchObject({
			ok: true,
			needs: [{ sources: ['r1', 'r2'] }, { sources: ['r3'] }],
			unassigned: ['r4'],
			repairs: { repeated: ['r1', 'r3'], unknownCount: 1 },
		});
	});

	it('refuses a need left without a source after the repair', () => {
		const answer = {
			needs: [good.needs[0], { text: 'לנוח', sources: ['r1'] }],
			unassigned: ['r4'],
		};
		expect(errorsOf(answer)).toEqual([expect.stringContaining('Need 2 has no source')]);
	});

	it('refuses too many needs, and too few of a large class', () => {
		expect(errorsOf(good, 1)).toEqual(['There are 2 needs; exactly 1 are required.']);
		const large = Array.from({ length: 9 }, (_, i) => ({
			itemId: `s${i}`,
			text: `${i}`,
			count: 1,
		}));
		const answer: Answer = {
			needs: [0, 1, 2].map((n) => ({
				text: `need ${n}`,
				sources: [0, 1, 2].map((i) => `s${n * 3 + i}`),
			})),
			unassigned: [],
		};
		const result = validateMix(asModelAnswer(answer), large, 4);
		expect(result).toEqual({
			ok: false,
			errors: ['There are 3 needs; exactly 4 are required.'],
		});
	});

	it('accepts one need less where two students of a small class asked for the same', () => {
		expect(validate(good, 3).ok).toBe(true);
	});

	it('refuses a small class that was folded into less than half of the needs', () => {
		const one: Answer = {
			needs: [{ text: 'הכול', sources: ['r1', 'r2', 'r3'] }],
			unassigned: ['r4'],
		};
		expect(errorsOf(one, 3)).toEqual(['There are 1 needs; exactly 3 are required.']);
	});

	it('accepts fewer needs only when fewer sentences are real needs', () => {
		const answer: Answer = {
			needs: [
				{ text: 'להתרכז', sources: ['r1'] },
				{ text: 'לנוח', sources: ['r3'] },
			],
			unassigned: ['r2', 'r4'],
		};
		expect(validate(answer, 4).ok).toBe(true);
	});

	it('refuses an answer that placed nothing', () => {
		expect(errorsOf({ needs: [], unassigned: ['r1', 'r2', 'r3', 'r4'] })).toEqual([
			'No sentence was placed under a need.',
		]);
	});

	it('refuses empty, long and equal texts', () => {
		const withTexts = (first: string, second: string): string[] =>
			errorsOf({
				needs: [
					{ text: first, sources: ['r1', 'r2'] },
					{ text: second, sources: ['r3'] },
				],
				unassigned: ['r4'],
			});
		expect(withTexts(' ', 'לנוח')).toEqual(['Need 1 has no text.']);
		expect(withTexts('לנוח', 'לנוח!')).toEqual(['Needs 1 and 2 have the same text.']);
		expect(withTexts('לנוח', 'ל'.repeat(81))).toEqual(['Need 2 is longer than 80 characters.']);
		expect(withTexts(Array(13).fill('לי').join(' '), 'לנוח')).toEqual([
			'Need 1 is longer than 12 words.',
		]);
	});

	it('counts a negated infinitive as an infinitive, and a plain "לא" as none', () => {
		const result = validate({
			needs: [
				{ text: 'לא לפחד', sources: ['r1', 'r2'] },
				{ text: 'לא יצלמו אותי', sources: ['r3'] },
			],
			unassigned: ['r4'],
		});
		expect(result).toMatchObject({ ok: true, metrics: { infinitiveShare: 0.5 } });
	});
});
